package com.quickbite.payment.repository;

import com.quickbite.payment.domain.Payment;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;

public interface PaymentRepository extends JpaRepository<Payment, Long> {

    Optional<Payment> findByIdempotencyKey(String key);

    List<Payment> findByOrderIdOrderByCreatedAtDesc(Long orderId);

    Page<Payment> findByUserId(Long userId, Pageable pageable);

    Page<Payment> findByStatus(Payment.Status status, Pageable pageable);

    long countByStatus(Payment.Status status);

    @Query("select coalesce(sum(p.amount), 0) from Payment p where p.status in (com.quickbite.payment.domain.Payment.Status.SUCCESS, com.quickbite.payment.domain.Payment.Status.AUTHORIZED)")
    BigDecimal sumCollected();

    @Query("select coalesce(sum(p.amount), 0) from Payment p where p.status = com.quickbite.payment.domain.Payment.Status.REFUNDED")
    BigDecimal sumRefunded();
}
