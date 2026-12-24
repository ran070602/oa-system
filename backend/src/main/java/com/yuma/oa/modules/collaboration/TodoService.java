package com.yuma.oa.modules.collaboration;

import com.yuma.oa.common.api.PageResult;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Profile("!test & !flowable-test")
@RequiredArgsConstructor
public class TodoService {
    public enum Scope { ALL, WORK, APPROVAL }

    private final TodoMapper mapper;

    @Transactional(readOnly = true)
    public PageResult<TodoMapper.Todo> list(long employee, String employeeNo, boolean canApprove, Scope scope, long page, int size) {
        long offset = CollaborationService.offset(page, size);
        if (!canApprove && scope == Scope.APPROVAL) return new PageResult<>(page, size, 0, List.of());
        boolean work = scope != Scope.APPROVAL;
        boolean approval = canApprove && scope != Scope.WORK;
        return new PageResult<>(page, size, mapper.count(employee, employeeNo, work, approval),
                mapper.list(employee, employeeNo, work, approval, size, offset));
    }
}
