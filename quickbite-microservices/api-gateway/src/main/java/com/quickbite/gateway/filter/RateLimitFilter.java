package com.quickbite.gateway.filter;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.quickbite.common.dto.ApiResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.cloud.gateway.filter.GatewayFilterChain;
import org.springframework.cloud.gateway.filter.GlobalFilter;
import org.springframework.core.Ordered;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ServerWebExchange;
import reactor.core.publisher.Mono;

import java.net.InetSocketAddress;
import java.util.List;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Fixed window rate limiter per client IP (in memory, no Redis needed for the demo).
 * Protects the system during traffic spikes and slows down credential stuffing on login/OTP endpoints.
 */
@Component
public class RateLimitFilter implements GlobalFilter, Ordered {

    private static final long WINDOW_MS = 60_000;

    private static final class Window {
        final long start;
        final AtomicInteger count = new AtomicInteger();

        Window(long start) {
            this.start = start;
        }
    }

    private final ConcurrentHashMap<String, Window> windows = new ConcurrentHashMap<>();
    private final int limit;
    private final int authLimit;
    private final ObjectMapper mapper;

    public RateLimitFilter(ObjectMapper mapper,
                           @Value("${quickbite.gateway.rate-limit-per-minute:600}") int limit,
                           @Value("${quickbite.gateway.auth-rate-limit-per-minute:30}") int authLimit) {
        this.mapper = mapper;
        this.limit = limit;
        this.authLimit = authLimit;
    }

    @Override
    public Mono<Void> filter(ServerWebExchange exchange, GatewayFilterChain chain) {
        String path = exchange.getRequest().getURI().getPath();
        boolean sensitive = path.startsWith("/api/auth/login") || path.startsWith("/api/auth/otp") || path.startsWith("/api/auth/password");
        int max = sensitive ? authLimit : limit;
        String key = clientIp(exchange) + (sensitive ? "|auth" : "");

        long now = System.currentTimeMillis();
        if (windows.size() > 20_000) windows.entrySet().removeIf(e -> now - e.getValue().start > WINDOW_MS);
        Window w = windows.compute(key, (k, old) -> old == null || now - old.start >= WINDOW_MS ? new Window(now) : old);
        int used = w.count.incrementAndGet();
        var response = exchange.getResponse();
        response.getHeaders().set("X-RateLimit-Remaining", String.valueOf(Math.max(0, max - used)));

        if (used > max) {
            long retry = Math.max(1, (WINDOW_MS - (now - w.start)) / 1000);
            response.setStatusCode(HttpStatus.TOO_MANY_REQUESTS);
            response.getHeaders().set("Retry-After", String.valueOf(retry));
            response.getHeaders().setContentType(MediaType.APPLICATION_JSON);
            try {
                byte[] body = mapper.writeValueAsBytes(ApiResponse.error("TOO_MANY_REQUESTS",
                        "Too many requests. Please retry in " + retry + "s.", path, List.of()));
                return response.writeWith(Mono.just(response.bufferFactory().wrap(body)));
            } catch (Exception e) {
                return response.setComplete();
            }
        }
        return chain.filter(exchange);
    }

    private static String clientIp(ServerWebExchange exchange) {
        String forwarded = exchange.getRequest().getHeaders().getFirst("X-Forwarded-For");
        if (forwarded != null && !forwarded.isBlank()) return forwarded.split(",")[0].trim();
        InetSocketAddress addr = exchange.getRequest().getRemoteAddress();
        return addr == null ? "unknown" : addr.getAddress().getHostAddress();
    }

    @Override
    public int getOrder() {
        return -200;
    }
}
