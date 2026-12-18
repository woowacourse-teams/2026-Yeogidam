package com.yeogidam.media.instagram.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;

import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.time.Duration;
import java.util.concurrent.CountDownLatch;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;

/**
 * 공유 링크용 RestClient 빈의 설정을 로컬 서버로 검증한다.
 * MockRestServiceServer는 요청 팩토리를 바꿔 끼워 이 빈의 리다이렉트와 제한 시간 설정을 타지 않는다.
 */
class InstagramConfigTest {

    private static final Duration LONGER_THAN_SHARE_LINK_TIMEOUT = Duration.ofSeconds(6);

    private final CountDownLatch serverStopped = new CountDownLatch(1);
    private HttpServer server;
    private RestClient restClient;

    @BeforeEach
    void setUp() throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/share/redirect", exchange -> {
            exchange.getResponseHeaders().add(HttpHeaders.LOCATION, "/reel/DgUusUhxd_w/");
            exchange.sendResponseHeaders(HttpStatus.FOUND.value(), -1);
            exchange.close();
        });
        server.createContext("/reel/", exchange -> {
            exchange.sendResponseHeaders(HttpStatus.OK.value(), -1);
            exchange.close();
        });
        server.createContext("/share/silent", exchange -> awaitServerStop());
        server.start();
        restClient = new InstagramConfig().instagramShareLinkRestClient(RestClient.builder());
    }

    @AfterEach
    void tearDown() {
        serverStopped.countDown();
        server.stop(0);
    }

    @Test
    void 공유_링크_요청은_리다이렉트를_따라가지_않고_첫_응답을_돌려준다() {
        // when
        HttpStatusCode status = restClient.get()
                .uri(url("/share/redirect"))
                .exchange((request, response) -> response.getStatusCode());

        // then
        assertThat(status).isEqualTo(HttpStatus.FOUND);
    }

    @Test
    void 공유_링크_요청은_응답이_없으면_제한_시간_뒤에_예외가_발생한다() {
        // when & then
        assertTimeoutPreemptively(LONGER_THAN_SHARE_LINK_TIMEOUT, () ->
                assertThatThrownBy(() -> restClient.get()
                        .uri(url("/share/silent"))
                        .exchange((request, response) -> response.getStatusCode()))
                        .isInstanceOf(ResourceAccessException.class));
    }

    private String url(String path) {
        return "http://127.0.0.1:" + server.getAddress().getPort() + path;
    }

    private void awaitServerStop() {
        try {
            serverStopped.await();
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
        }
    }
}
