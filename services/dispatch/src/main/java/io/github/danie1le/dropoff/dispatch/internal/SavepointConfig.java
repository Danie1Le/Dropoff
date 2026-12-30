package io.github.danie1le.dropoff.dispatch.internal;

import org.springframework.boot.transaction.autoconfigure.TransactionManagerCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.orm.jpa.JpaTransactionManager;

/** Allows {@code Propagation.NESTED}, which is off by default: {@link DispatchService#offerOldestWaiting} needs it. */
@Configuration(proxyBeanMethods = false)
class SavepointConfig {

    @Bean
    TransactionManagerCustomizer<JpaTransactionManager> allowSavepoints() {
        return manager -> manager.setNestedTransactionAllowed(true);
    }
}
