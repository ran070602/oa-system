package com.yuma.oa.infrastructure.web;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import lombok.extern.slf4j.Slf4j;
import org.slf4j.MDC;
import org.springframework.core.annotation.Order;
import org.springframework.core.Ordered;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

@Slf4j
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class TraceFilter extends OncePerRequestFilter {
    /** 在一次请求内建立追踪标识，并在请求结束时清理日志上下文。 */
    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain chain) throws IOException, ServletException {
        String traceId = UUID.randomUUID().toString();
        long start = System.nanoTime();
        response.setHeader("X-Trace-Id", traceId);
        try (var ignored = MDC.putCloseable("traceId", traceId)) {
            try {
                chain.doFilter(request, response);
            } finally {
                log.info("method={} route={} status={} durationMs={}", request.getMethod(),
                        request.getAttribute(org.springframework.web.servlet.HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE),
                        response.getStatus(), TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - start));
            }
        }
    }
}
