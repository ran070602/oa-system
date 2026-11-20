package com.yuma.oa.modules.travel.application;

import com.yuma.oa.common.exception.BusinessException;
import com.yuma.oa.common.exception.ErrorCode;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

@Service
@Profile("!test & !auth-only & !flowable-test")
@RequiredArgsConstructor
public class TravelExpenseAttachmentService {
    private final JdbcTemplate jdbc;
    @Value("${oa.attachments.directory:}") private String directory;
    private static final int LIMIT = 10 * 1024 * 1024;
    public record FileData(String name, byte[] bytes) {}
    public record Metadata(String id, String name, long byteSize) {}

    /** 校验草稿所有者后按上传顺序查询附件元数据。 */
    public java.util.List<Metadata> list(long employeeId, long draftId) {
        var owners = jdbc.query("SELECT applicant_id FROM oa_travel_expense_draft WHERE id=?",(rs,n)->rs.getLong(1),draftId);
        if (owners.isEmpty() || owners.getFirst() != employeeId) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        return jdbc.query("SELECT id,original_name,byte_size FROM oa_travel_expense_attachment WHERE draft_id=? ORDER BY created_at,id",(rs,n)->new Metadata(rs.getString(1),rs.getString(2),rs.getLong(3)),draftId);
    }

    /** 锁定草稿后校验附件数量与内容，事务回滚时清理已写入文件。 */
    @Transactional
    public String upload(long employeeId, long draftId, MultipartFile file) throws IOException {
        var owners = jdbc.query("SELECT applicant_id FROM oa_travel_expense_draft WHERE id=? FOR UPDATE", (rs,n)->rs.getLong(1),draftId);
        if (owners.isEmpty() || owners.getFirst() != employeeId) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        Long count = jdbc.queryForObject("SELECT COUNT(*) FROM oa_travel_expense_attachment WHERE draft_id=?",Long.class,draftId);
        if (count == null || count >= 5) throw invalid("每笔最多上传 5 个附件");
        if (file.isEmpty() || file.getSize() > LIMIT) throw invalid("附件大小必须大于 0 且不超过 10 MB");
        byte[] bytes = file.getBytes();
        if (bytes.length == 0 || bytes.length > LIMIT) throw invalid("附件大小无效");
        String type = contentType(bytes);
        String raw = file.getOriginalFilename();
        String name = raw == null ? "attachment" : raw.replace('\\','/').replaceAll(".*/", "").replaceAll("[\\p{Cntrl}]", "_");
        if (name.isBlank()) name = "attachment";
        if (name.length() > 200) name = name.substring(0,200);
        String lower = name.toLowerCase(java.util.Locale.ROOT);
        if (!(type.equals("application/pdf") && lower.endsWith(".pdf"))
                && !(type.equals("image/png") && lower.endsWith(".png"))
                && !(type.equals("image/jpeg") && (lower.endsWith(".jpg") || lower.endsWith(".jpeg")))) {
            throw invalid("文件扩展名与内容类型不一致");
        }
        Path root = root();
        Files.createDirectories(root);
        String id = UUID.randomUUID().toString();
        Path target = root.resolve(id);
        Files.write(target,bytes,StandardOpenOption.CREATE_NEW,StandardOpenOption.WRITE);
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            /** 事务回滚时删除本次上传的文件。 */
            @Override public void afterCompletion(int status) {
                if (status != STATUS_COMMITTED) try { Files.deleteIfExists(target); } catch (IOException ignored) { /* orphan cleanup is operational */ }
            }
        });
        jdbc.update("INSERT INTO oa_travel_expense_attachment(id,draft_id,original_name,content_type,byte_size) VALUES(?,?,?,?,?)",id,draftId,name,type,bytes.length);
        return id;
    }

    /** 核对附件与当前员工的草稿归属后读取文件。 */
    public FileData download(long employeeId, String id) throws IOException {
        var rows = jdbc.query("SELECT f.original_name FROM oa_travel_expense_attachment f JOIN oa_travel_expense_draft d ON d.id=f.draft_id WHERE f.id=? AND d.applicant_id=?",(rs,n)->rs.getString(1),id,employeeId);
        if (rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        try { if (!UUID.fromString(id).toString().equals(id)) throw new IllegalArgumentException(); }
        catch (IllegalArgumentException failure) { throw new ResponseStatusException(HttpStatus.NOT_FOUND); }
        return new FileData(rows.getFirst(),Files.readAllBytes(root().resolve(id)));
    }
    /** 解析配置的报销附件存储目录。 */
    private Path root() {
        if (directory.isBlank()) throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,"附件存储未配置");
        return Path.of(directory).toAbsolutePath().normalize();
    }
    /** 根据文件签名识别允许上传的附件格式。 */
    private static String contentType(byte[] b) {
        if (b.length >= 5 && b[0]=='%' && b[1]=='P' && b[2]=='D' && b[3]=='F' && b[4]=='-') return "application/pdf";
        if (b.length >= 8 && (b[0]&255)==137 && b[1]=='P' && b[2]=='N' && b[3]=='G' && b[4]==13 && b[5]==10 && b[6]==26 && b[7]==10) return "image/png";
        if (b.length >= 3 && (b[0]&255)==255 && (b[1]&255)==216 && (b[2]&255)==255) return "image/jpeg";
        throw invalid("仅支持 PDF、PNG、JPG 文件");
    }
    /** 返回附件校验失败的具体说明。 */
    private static BusinessException invalid(String message) { return new BusinessException(ErrorCode.INVALID_ARGUMENT, message); }
}
