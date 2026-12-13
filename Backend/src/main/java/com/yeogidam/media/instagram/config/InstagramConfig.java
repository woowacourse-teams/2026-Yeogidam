package com.yeogidam.media.instagram.config;

import java.net.http.HttpClient;
import java.time.Duration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

@Configuration
public class InstagramConfig {

    private static final Duration SHARE_LINK_TIMEOUT = Duration.ofSeconds(3);

    @Bean("instagramRestClient")
    public RestClient instagramRestClient(RestClient.Builder builder) {
        return builder.build();
    }

    /** 공유 링크는 첫 응답의 Location만 읽으므로 리다이렉트를 따라가지 않는다. 요청 스레드가 기다리므로 제한 시간을 짧게 둔다. */
    @Bean("instagramShareLinkRestClient")
    public RestClient instagramShareLinkRestClient(RestClient.Builder builder) {
        HttpClient httpClient = HttpClient.newBuilder()
                .connectTimeout(SHARE_LINK_TIMEOUT)
                .followRedirects(HttpClient.Redirect.NEVER)
                .build();
        JdkClientHttpRequestFactory requestFactory = new JdkClientHttpRequestFactory(httpClient);
        requestFactory.setReadTimeout(SHARE_LINK_TIMEOUT);
        return builder.requestFactory(requestFactory)
                .build();
    }
}
