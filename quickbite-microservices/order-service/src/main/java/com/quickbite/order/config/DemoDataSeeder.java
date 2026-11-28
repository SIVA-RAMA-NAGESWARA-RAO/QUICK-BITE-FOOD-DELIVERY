package com.quickbite.order.config;

import com.quickbite.order.domain.PromoCode;
import com.quickbite.order.repository.PromoCodeRepository;
import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

import java.util.List;

@Component
@ConditionalOnProperty(name = "quickbite.seed.enabled", havingValue = "true")
public class DemoDataSeeder implements CommandLineRunner {

    private final PromoCodeRepository promos;

    public DemoDataSeeder(PromoCodeRepository promos) {
        this.promos = promos;
    }

    @Override
    public void run(String... args) {
        if (promos.count() > 0) return;
        promos.saveAll(List.of(
                new PromoCode("WELCOME20", "20% off your order (up to 100) on orders above 199", 20, "100", "199"),
                new PromoCode("FEAST15", "15% off (up to 150) on orders above 499", 15, "150", "499"),
                new PromoCode("LUNCH10", "10% off (up to 60) on any order above 99", 10, "60", "99")));
    }
}
