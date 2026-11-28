package com.quickbite.order.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.cloud.client.loadbalancer.LoadBalanced;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.web.client.RestClient;

import java.time.Duration;

@Configuration
@EnableScheduling
public class ClientConfig {

    /** Load balanced builder: "http://payment-service" is resolved through Eureka with round-robin. */
    @Bean
    @LoadBalanced
    public RestClient.Builder loadBalancedRestClientBuilder(@Value("${quickbite.clients.connect-timeout-ms:2000}") int connect,
                                                            @Value("${quickbite.clients.read-timeout-ms:5000}") int read) {
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(Duration.ofMillis(connect));
        factory.setReadTimeout(Duration.ofMillis(read));
        return RestClient.builder().requestFactory(factory);
    }
}
