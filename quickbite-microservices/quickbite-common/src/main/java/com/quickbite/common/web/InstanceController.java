package com.quickbite.common.web;

import com.quickbite.common.dto.ApiResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.lang.management.ManagementFactory;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Load balancing demo endpoint. Start two instances of any service (different ports) and call the
 * gateway path repeatedly - the "port" value alternates, proving Eureka + Spring Cloud LoadBalancer
 * round-robin. Public so it works as a quick smoke test.
 */
@RestController
public class InstanceController {

    private final Environment env;
    private final String serviceName;

    public InstanceController(Environment env, @Value("${spring.application.name}") String serviceName) {
        this.env = env;
        this.serviceName = serviceName;
    }

    @GetMapping("${quickbite.instance-path:/api/_instance}")
    public ApiResponse<Map<String, Object>> instance() {
        Map<String, Object> info = new LinkedHashMap<>();
        info.put("service", serviceName);
        info.put("port", env.getProperty("local.server.port", env.getProperty("server.port", "?")));
        info.put("pid", ProcessHandle.current().pid());
        info.put("uptimeSeconds", ManagementFactory.getRuntimeMXBean().getUptime() / 1000);
        return ApiResponse.ok("Served by " + serviceName, info);
    }
}
