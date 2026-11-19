package com.yuma.oa.common.api;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;

public record PageQuery(@Min(1) int page, @Min(1) @Max(MAX_SIZE) int size) {
    public static final int MAX_SIZE = 100;
}
