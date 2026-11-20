package com.yuma.oa.modules.search;

import com.yuma.oa.common.api.PageResult;
import com.yuma.oa.modules.system.application.EmployeeLoginService;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
@Profile("!test & !flowable-test")
@RequiredArgsConstructor
public class GlobalSearchService {
    public enum Type { EMPLOYEE, WORK_TASK, SCHEDULE, NOTIFICATION }

    private final EmployeeLoginService login;
    private final GlobalSearchMapper mapper;

    @Transactional(readOnly = true)
    public PageResult<GlobalSearchMapper.Hit> search(long account, String keyword, Type type, long page, int size) {
        String query = keyword.strip();
        if (query.isBlank() || query.length() > 80 || page < 1 || size < 1 || size > 50 || page - 1 > Long.MAX_VALUE / size) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        }
        long employee = login.current(account).id();
        String source = type == null ? null : type.name();
        return new PageResult<>(page, size, mapper.count(account, employee, query, source),
                mapper.list(account, employee, query, source, size, (page - 1) * size));
    }
}
