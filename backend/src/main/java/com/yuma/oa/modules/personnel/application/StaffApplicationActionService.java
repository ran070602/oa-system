package com.yuma.oa.modules.personnel.application;
import com.yuma.oa.modules.approval.application.ApprovalBusiness;
import com.yuma.oa.modules.approval.application.ApprovalOperations;
import com.yuma.oa.modules.personnel.domain.StaffApplicationType;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Service;
@Service
@Profile("!test & !auth-only & !flowable-test")
@RequiredArgsConstructor
public class StaffApplicationActionService {
    private final ApprovalOperations operations;
    public void complete(StaffApplicationType type,String taskId,long actorId,String actorNo,String actorName,String action,String comment) {
        operations.complete(ApprovalBusiness.from(type.businessType),taskId,actorId,actorNo,actorName,action,comment);
    }
    public void withdraw(StaffApplicationType type,long id,long actorId,String actorName) {
        operations.withdraw(ApprovalBusiness.from(type.businessType),id,actorId);
    }
}
