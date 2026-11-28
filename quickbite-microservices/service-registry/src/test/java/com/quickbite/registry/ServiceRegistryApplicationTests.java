package com.quickbite.registry;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class ServiceRegistryApplicationTests {

    @Autowired
    private TestRestTemplate rest;

    @Test
    void eurekaApiIsServing() {
        var res = rest.getForEntity("/eureka/apps", String.class);
        assertThat(res.getStatusCode().is2xxSuccessful()).isTrue();
    }

    @Test
    void healthIsUp() {
        assertThat(rest.getForObject("/actuator/health", String.class)).contains("UP");
    }
}
