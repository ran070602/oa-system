package com.yuma.oa.modules.travel.infrastructure;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;

/** 报销附件持久化数据，上传时间由数据库填充。 */
@TableName("oa_travel_expense_attachment")
public record TravelExpenseAttachment(@TableId(type = IdType.INPUT) String id, long draftId, String originalName,
                                      String contentType, long byteSize) {}
