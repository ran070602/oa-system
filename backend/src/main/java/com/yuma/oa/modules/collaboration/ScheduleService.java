package com.yuma.oa.modules.collaboration;

import com.yuma.oa.common.api.PageResult;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
@Profile("!test & !flowable-test")
@RequiredArgsConstructor
public class ScheduleService {
    static final ZoneOffset BEIJING = ZoneOffset.ofHours(8);
    private final ScheduleMapper mapper;

    public record Item(String id, String title, String description, OffsetDateTime startAt,
                       OffsetDateTime endAt, OffsetDateTime cancelledAt, int revision) {}

    @Transactional(readOnly = true)
    public PageResult<Item> list(long owner, LocalDate from, LocalDate to, long page, int size) {
        checkWindow(from, to);
        long offset = CollaborationService.offset(page, size);
        return new PageResult<>(page, size, mapper.count(owner, from.atStartOfDay(), to.atStartOfDay()),
                mapper.list(owner, from.atStartOfDay(), to.atStartOfDay(), size, offset).stream().map(ScheduleService::view).toList());
    }

    @Transactional(readOnly = true)
    public PageResult<ScheduleMapper.Deadline> deadlines(long owner, LocalDate from, LocalDate to, long page, int size) {
        checkWindow(from, to);
        long offset = CollaborationService.offset(page, size);
        return new PageResult<>(page, size, mapper.countDeadlines(owner, from, to),
                mapper.deadlines(owner, from, to, size, offset));
    }

    public Item find(long owner, long id) {
        var schedule = mapper.find(owner, id);
        if (schedule == null) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        return view(schedule);
    }

    @Transactional
    public Item create(long owner, String title, String description, OffsetDateTime start, OffsetDateTime end) {
        var startLocal = local(start);
        var endLocal = local(end);
        checkInterval(startLocal, endLocal);
        mapper.create(owner, title.strip(), description == null ? "" : description.strip(), startLocal, endLocal);
        return find(owner, mapper.insertedId());
    }

    @Transactional
    public Item edit(long owner, long id, int revision, String title, String description, OffsetDateTime start, OffsetDateTime end) {
        var startLocal = local(start);
        var endLocal = local(end);
        checkInterval(startLocal, endLocal);
        checkWrite(owner, id, mapper.edit(owner, id, revision, title.strip(),
                description == null ? "" : description.strip(), startLocal, endLocal));
        return find(owner, id);
    }

    @Transactional
    public Item cancel(long owner, long id, int revision) {
        checkWrite(owner, id, mapper.cancel(owner, id, revision, LocalDateTime.now(BEIJING)));
        return find(owner, id);
    }

    private void checkWrite(long owner, long id, int affected) {
        if (affected != 1) {
            find(owner, id);
            throw new ResponseStatusException(HttpStatus.CONFLICT);
        }
    }

    private static void checkWindow(LocalDate from, LocalDate to) {
        long days = ChronoUnit.DAYS.between(from, to);
        if (days < 1 || days > 93 || from.getYear() < 1000 || to.getYear() > 9999) throw invalid();
    }

    private static void checkInterval(LocalDateTime start, LocalDateTime end) {
        if (!end.isAfter(start) || start.getYear() < 1000 || end.getYear() > 9999) throw invalid();
    }

    private static LocalDateTime local(OffsetDateTime value) {
        return value.withOffsetSameInstant(BEIJING).toLocalDateTime().truncatedTo(ChronoUnit.MILLIS);
    }

    private static Item view(ScheduleMapper.Schedule row) {
        return new Item(row.id(), row.title(), row.description(), row.startAt().atOffset(BEIJING), row.endAt().atOffset(BEIJING),
                row.cancelledAt() == null ? null : row.cancelledAt().atOffset(BEIJING), row.revision());
    }

    private static ResponseStatusException invalid() { return new ResponseStatusException(HttpStatus.BAD_REQUEST); }
}
