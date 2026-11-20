package com.yuma.oa.common.api;

import java.util.List;

public record PageResult<T>(long page, long size, long total, List<T> records) {
    /** 复制记录列表，避免调用方修改已组装的分页结果。 */
    public PageResult {
        records = List.copyOf(records);
    }
}
