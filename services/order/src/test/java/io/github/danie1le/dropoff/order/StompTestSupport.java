package io.github.danie1le.dropoff.order;

import java.time.Duration;
import org.awaitility.Awaitility;
import org.springframework.messaging.Message;
import org.springframework.messaging.simp.SimpMessageHeaderAccessor;
import org.springframework.messaging.simp.SimpMessageType;
import org.springframework.messaging.simp.broker.SimpleBrokerMessageHandler;
import org.springframework.messaging.support.MessageBuilder;

/** Helpers for tests that talk STOMP to {@code /ws}. Public so tests in {@code order.internal} can use them too. */
public final class StompTestSupport {

    private StompTestSupport() {}

    /**
     * Waits until the broker has registered a subscription to the destination. SUBSCRIBE has no reply from the simple
     * broker, so this polls its registry instead of guessing a delay.
     */
    public static void awaitSubscribed(SimpleBrokerMessageHandler broker, String destination, Duration atMost) {
        SimpMessageHeaderAccessor probe = SimpMessageHeaderAccessor.create(SimpMessageType.MESSAGE);
        probe.setDestination(destination);
        Message<byte[]> message = MessageBuilder.createMessage(new byte[0], probe.getMessageHeaders());
        Awaitility.await()
                .pollDelay(Duration.ZERO)
                .pollInterval(Duration.ofMillis(10))
                .atMost(atMost)
                .until(() -> !broker.getSubscriptionRegistry()
                        .findSubscriptions(message)
                        .isEmpty());
    }
}
