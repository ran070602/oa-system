package com.yuma.oa.common.api;

import java.util.List;

public record PageResult<T>(long page, long size, long total, List<T> records) {
    public PageResult {
        records = List.copyOf(records);
    }
}
