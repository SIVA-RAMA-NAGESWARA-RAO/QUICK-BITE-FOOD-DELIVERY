package com.quickbite.order.service;

import com.quickbite.common.exception.ApiException;
import com.quickbite.order.domain.PromoCode;
import com.quickbite.order.dto.OrderDtos.PromoResult;
import com.quickbite.order.repository.PromoCodeRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.List;

@Service
@Transactional(readOnly = true)
public class PromoService {

    private final PromoCodeRepository promos;

    public PromoService(PromoCodeRepository promos) {
        this.promos = promos;
    }

    /** Returns the discount for a code, or ZERO when no code was supplied. Invalid codes are a 400. */
    public BigDecimal discount(String code, BigDecimal subtotal) {
        if (code == null || code.isBlank()) return BigDecimal.ZERO;
        return evaluate(code, subtotal).discount();
    }

    public PromoResult evaluate(String code, BigDecimal subtotal) {
        PromoCode p = promos.findByCodeIgnoreCase(code.trim())
                .filter(c -> c.isActive() && (c.getExpiresAt() == null || c.getExpiresAt().isAfter(Instant.now())))
                .orElseThrow(() -> ApiException.badRequest("Promo code '" + code.trim().toUpperCase() + "' is not valid"));
        if (subtotal.compareTo(p.getMinOrder()) < 0) {
            throw ApiException.badRequest("Add items worth " + p.getMinOrder().subtract(subtotal).setScale(0, RoundingMode.CEILING)
                    + " more to use " + p.getCode());
        }
        BigDecimal raw = subtotal.multiply(BigDecimal.valueOf(p.getPercentOff())).divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP);
        return new PromoResult(p.getCode(), p.getDescription(), raw.min(p.getMaxDiscount()), subtotal);
    }

    public List<PromoCode> active() {
        return promos.findByActiveTrueOrderByCodeAsc();
    }
}
