package io.github.danie1le.dropoff.order.internal;

import java.time.Duration;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Lazy;
import org.springframework.messaging.simp.config.ChannelRegistration;
import org.springframework.messaging.simp.config.MessageBrokerRegistry;
import org.springframework.scheduling.TaskScheduler;
import org.springframework.web.socket.config.annotation.EnableWebSocketMessageBroker;
import org.springframework.web.socket.config.annotation.StompEndpointRegistry;
import org.springframework.web.socket.config.annotation.WebSocketMessageBrokerConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketTransportRegistration;

/**
 * STOMP over raw WebSocket at {@code /ws}, with no SockJS fallback, so the simulator's hand-written client over
 * {@code java.net.http.WebSocket} can connect (M4-1, #42). An in-memory simple broker serves {@code /topic}; clients
 * subscribe to {@code /topic/orders/{id}} and never send (see {@link StompClientGuard}).
 */
@Configuration(proxyBeanMethods = false)
@EnableWebSocketMessageBroker
class WebSocketConfig implements WebSocketMessageBrokerConfigurer {

    /** Clients only send small control frames such as {@code SUBSCRIBE}, so 8 KiB is plenty. */
    static final int MESSAGE_SIZE_LIMIT_BYTES = 8 * 1024;

    /**
     * How often the broker sends a heartbeat, to a client that asks for them, and the shortest interval it expects from
     * one. The web app (orderTopic.ts) and nginx's {@code /ws} timeout rely on hearing it this often. The broker drops a
     * session after three of the client's intervals without a word, 90 s for the web app's 30 s, so a connection that
     * died without closing doesn't keep its subscriptions.
     */
    static final Duration HEARTBEAT = Duration.ofSeconds(10);

    private final StompClientGuard guard;
    private final TaskScheduler scheduler;

    /** The scheduler is Spring's own for the message broker, and is lazy because that bean needs this configuration. */
    WebSocketConfig(StompClientGuard guard, @Lazy @Qualifier("messageBrokerTaskScheduler") TaskScheduler scheduler) {
        this.guard = guard;
        this.scheduler = scheduler;
    }

    @Override
    public void registerStompEndpoints(StompEndpointRegistry registry) {
        registry.addEndpoint("/ws");
    }

    @Override
    public void configureMessageBroker(MessageBrokerRegistry registry) {
        registry.enableSimpleBroker("/topic")
                .setHeartbeatValue(new long[] {HEARTBEAT.toMillis(), HEARTBEAT.toMillis()})
                .setTaskScheduler(scheduler);
        // The outbound channel is a thread pool; without this, two STATUS messages for one session can swap places.
        registry.setPreservePublishOrder(true);
    }

    @Override
    public void configureWebSocketTransport(WebSocketTransportRegistration registration) {
        registration.setMessageSizeLimit(MESSAGE_SIZE_LIMIT_BYTES);
    }

    @Override
    public void configureClientInboundChannel(ChannelRegistration registration) {
        registration.interceptors(guard);
    }
}
