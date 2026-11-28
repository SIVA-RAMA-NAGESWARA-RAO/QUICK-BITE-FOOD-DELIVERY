package com.quickbite.auth.config;

import com.quickbite.auth.domain.User;
import com.quickbite.auth.repository.UserRepository;
import com.quickbite.common.model.Role;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

/**
 * Creates the demo accounts on first start. IDs are deterministic on a fresh database:
 * 1 admin, 2 owner (Smokehouse, Fire &amp; Dough, Udupi Tiffin), 3 customer, 4 owner2 (Dum Pukht, Sakura, Sugar Lane).
 * restaurant-service seeds restaurants for owner ids 2 and 4.
 */
@Configuration
@EnableScheduling
public class DemoDataSeeder {

    private static final Logger log = LoggerFactory.getLogger(DemoDataSeeder.class);

    @Component
    @ConditionalOnProperty(name = "quickbite.seed.enabled", havingValue = "true")
    static class Runner implements CommandLineRunner {
        private final UserRepository users;
        private final PasswordEncoder encoder;

        Runner(UserRepository users, PasswordEncoder encoder) {
            this.users = users;
            this.encoder = encoder;
        }

        @Override
        public void run(String... args) {
            if (users.count() > 0) return;
            create("QuickBite Admin", "admin@quickbite.com", "Admin@123", Role.ADMIN, "9000000001");
            create("Ravi Kumar (Owner)", "owner@quickbite.com", "Owner@123", Role.RESTAURANT_OWNER, "9000000002");
            create("Priya Sharma", "customer@quickbite.com", "Customer@123", Role.CUSTOMER, "9000000003");
            create("Meera Nair (Owner)", "owner2@quickbite.com", "Owner@123", Role.RESTAURANT_OWNER, "9000000004");
            log.info("Seeded demo users: admin@quickbite.com / owner@quickbite.com / owner2@quickbite.com / customer@quickbite.com");
        }

        private void create(String name, String email, String password, Role role, String phone) {
            User u = new User();
            u.setName(name);
            u.setEmail(email);
            u.setPhone(phone);
            u.setPasswordHash(encoder.encode(password));
            u.setRole(role);
            users.save(u);
        }
    }
}
