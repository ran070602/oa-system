package com.yuma.oa.modules.travel.application;

import com.yuma.oa.modules.approval.application.ApprovalBusiness;
import com.yuma.oa.modules.approval.application.ApprovalOperations;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Service;

/** 保留已有业务入口；常规决定与扩展动作共用锁、资格及 Flowable 流转规则。 */
@Service
@Profile("!test & !auth-only & !flowable-test")
@RequiredArgsConstructor
public class TravelExpenseActionService {
    private final ApprovalOperations operations;
    public void complete(String taskId,long actorId,String actorNo,String actorName,String action,String comment) {
        operations.complete(ApprovalBusiness.TRAVEL_EXPENSE,taskId,actorId,actorNo,actorName,action,comment);
    }
    public void withdraw(long id,long actorId,String actorName) {
        operations.withdraw(ApprovalBusiness.TRAVEL_EXPENSE,id,actorId);
    }
}
