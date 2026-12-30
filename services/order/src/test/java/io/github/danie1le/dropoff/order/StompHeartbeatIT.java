package io.github.danie1le.dropoff.order;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.danie1le.dropoff.TestcontainersConfiguration;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.WebSocket;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;

/**
 * The broker offers heartbeats and sends them on a quiet connection, so the web app can tell a dead one (#240). Uses a
 * plain WebSocket, since Spring's STOMP client does not show heartbeats to its handler.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
class StompHeartbeatIT {

    private final int port;

    StompHeartbeatIT(@LocalServerPort int port) {
        this.port = port;
    }

    @Test
    void sendsAHeartbeatOnAQuietConnection() throws Exception {
        BlockingQueue<String> received = new LinkedBlockingQueue<>();
        WebSocket socket = HttpClient.newHttpClient()
                .newWebSocketBuilder()
                .buildAsync(URI.create("ws://localhost:" + port + "/ws"), new WebSocket.Listener() {
                    @Override
                    public @Nullable CompletionStage<?> onText(WebSocket webSocket, CharSequence data, boolean last) {
                        received.add(data.toString());
                        webSocket.request(1);
                        return null;
                    }
                })
                .get(5, TimeUnit.SECONDS);
        try {
            socket.sendText("CONNECT\naccept-version:1.2\nhost:localhost\nheart-beat:30000,10000\n\n\0", true)
                    .get(5, TimeUnit.SECONDS);

            assertThat(received.poll(5, TimeUnit.SECONDS))
                    .startsWith("CONNECTED\n")
                    .contains("heart-beat:10000,10000");
            // The broker checks every 10 s for connections it has not written to for 10 s.
            assertThat(received.poll(25, TimeUnit.SECONDS)).isEqualTo("\n");
        } finally {
            socket.abort();
        }
    }
}
