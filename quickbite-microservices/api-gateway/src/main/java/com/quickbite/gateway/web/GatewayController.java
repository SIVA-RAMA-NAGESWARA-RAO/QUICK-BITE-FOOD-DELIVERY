package com.quickbite.gateway.web;

import com.quickbite.common.dto.ApiResponse;
import org.springframework.cloud.client.discovery.ReactiveDiscoveryClient;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import reactor.core.publisher.Mono;

import java.util.List;
import java.util.Map;
import java.util.TreeMap;

@RestController
public class GatewayController {

    private final ReactiveDiscoveryClient discovery;

    public GatewayController(ReactiveDiscoveryClient discovery) {
        this.discovery = discovery;
    }

    /** Circuit breaker fallback: forwarded here when a downstream service is down or too slow. */
    @RequestMapping("/fallback/{service}")
    public Mono<ResponseEntity<ApiResponse<Void>>> fallback(@PathVariable String service) {
        return Mono.just(ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(ApiResponse.error("SERVICE_UNAVAILABLE",
                "The " + service + " service is temporarily unavailable. Please try again in a few seconds.", "/fallback/" + service, List.of())));
    }

    /** Live view of Eureka: every service and every instance the load balancer can currently pick. */
    @GetMapping("/api/gateway/services")
    public Mono<ApiResponse<Map<String, List<String>>>> services() {
        return discovery.getServices().flatMap(id -> discovery.getInstances(id)
                        .map(i -> i.getHost() + ":" + i.getPort()).collectList().map(list -> Map.entry(id, list)))
                .collectMap(Map.Entry::getKey, Map.Entry::getValue, TreeMap::new)
                .map(m -> ApiResponse.ok("Services registered in Eureka", m));
    }
}
