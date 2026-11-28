package com.quickbite.auth.repository;

import com.quickbite.auth.domain.OtpToken;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.Optional;

public interface OtpTokenRepository extends JpaRepository<OtpToken, Long> {

    Optional<OtpToken> findFirstByEmailIgnoreCaseAndPurposeOrderByCreatedAtDesc(String email, OtpToken.Purpose purpose);

    @Modifying
    @Query("delete from OtpToken o where o.expiresAt < :now")
    int deleteExpired(@Param("now") Instant now);
}
