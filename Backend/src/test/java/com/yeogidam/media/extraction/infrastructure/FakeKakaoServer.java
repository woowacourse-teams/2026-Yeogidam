package com.yeogidam.media.extraction.infrastructure;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** 카카오 로컬 API의 키워드 검색과 주소 검색을 흉내 내는 테스트 서버. */
final class FakeKakaoServer {

    private static final int FIRST_SCATTERED_LONGITUDE = 128;

    private final HttpServer server;
    private final Map<String, String> responses = new HashMap<>();
    private final Map<String, String> addressResponses = new HashMap<>();
    private final Map<String, String> nearbyResponses = new HashMap<>();
    // 지역이나 건물 이름의 위치를 알아보는 검색(size=3)의 응답. 가게를 찾는 검색과 나눠 둔다.
    private final Map<String, String> locationResponses = new HashMap<>();
    private final List<String> queries = new ArrayList<>();
    private final List<String> addressQueries = new ArrayList<>();
    private Map<String, String> lastKeywordParameters = new HashMap<>();
    private String authorization;
    private int status = 200;

    FakeKakaoServer() throws IOException {
        server = HttpServer.create(new InetSocketAddress("localhost", 0), 0);
        server.createContext("/v2/local/search/keyword.json", this::handle);
        server.createContext("/v2/local/search/address.json", this::handleAddress);
        server.start();
    }

    private void handle(HttpExchange exchange) throws IOException {
        String query = readQuery(exchange.getRequestURI());
        int page = readPage(exchange.getRequestURI());
        authorization = exchange.getRequestHeaders().getFirst("Authorization");
        if ("3".equals(readParameters(exchange.getRequestURI()).get("size"))) {
            respond(exchange, locationResponses.getOrDefault(query, "{\"documents\":[]}"));
            return;
        }
        queries.add(query);
        lastKeywordParameters = readParameters(exchange.getRequestURI());
        Map<String, String> table = lastKeywordParameters.containsKey("x") ? nearbyResponses : responses;
        respond(exchange, table.getOrDefault(query + "|" + page, "{\"documents\":[]}"));
    }

    private void handleAddress(HttpExchange exchange) throws IOException {
        String query = readQuery(exchange.getRequestURI());
        addressQueries.add(query);
        respond(exchange, addressResponses.getOrDefault(query, "{\"documents\":[]}"));
    }

    private void respond(HttpExchange exchange, String body) throws IOException {
        byte[] response = body.getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().set("Content-Type", "application/json");
        exchange.sendResponseHeaders(status, response.length);
        try (OutputStream output = exchange.getResponseBody()) {
            output.write(response);
        }
    }

    private Map<String, String> readParameters(URI requestUri) {
        Map<String, String> parameters = new HashMap<>();
        for (String parameter : requestUri.getRawQuery().split("&")) {
            String[] pair = parameter.split("=", 2);
            parameters.put(pair[0], URLDecoder.decode(pair.length > 1 ? pair[1] : "", StandardCharsets.UTF_8));
        }
        return parameters;
    }

    private String readQuery(URI requestUri) {
        for (String parameter : requestUri.getRawQuery().split("&")) {
            if (parameter.startsWith("query=")) {
                return URLDecoder.decode(parameter.substring("query=".length()), StandardCharsets.UTF_8);
            }
        }
        throw new IllegalStateException("카카오 테스트 요청에 검색어가 없습니다.");
    }

    private int readPage(URI requestUri) {
        for (String parameter : requestUri.getRawQuery().split("&")) {
            if (parameter.startsWith("page=")) {
                return Integer.parseInt(parameter.substring("page=".length()));
            }
        }
        return 1;
    }

    void respondWith(String query, String response) {
        respondWithPage(query, 1, response);
    }

    void respondWithPage(String query, int page, String response) {
        responses.put(query + "|" + page, response);
    }

    void respondWithStatus(int status) {
        this.status = status;
    }

    void respondNearby(String query, String response) {
        nearbyResponses.put(query + "|1", response);
    }

    void respondToAddress(String address, String x, String y) {
        addressResponses.put(address,
                "{\"documents\":[{\"address_name\":\"" + address + "\",\"x\":\"" + x + "\",\"y\":\"" + y + "\"}]}");
    }

    /** 같은 주소가 여러 도시에 있을 때의 응답. 앞에서부터 경도 128도, 129도처럼 1도씩 떨어뜨려 둔다. */
    void respondToScatteredAddress(String query, String... addresses) {
        List<String> documents = new ArrayList<>();
        for (String address : addresses) {
            int longitude = FIRST_SCATTERED_LONGITUDE + documents.size();
            documents.add("{\"address_name\":\"" + address + "\",\"x\":\"" + longitude + "\",\"y\":\"37.0\"}");
        }
        addressResponses.put(query, "{\"documents\":[" + String.join(",", documents) + "]}");
    }

    void respondToLocation(String location, String response) {
        locationResponses.put(location, response);
    }

    List<String> addressQueries() {
        return addressQueries;
    }

    Map<String, String> lastKeywordParameters() {
        return lastKeywordParameters;
    }

    URI endpoint() {
        return URI.create("http://localhost:" + server.getAddress().getPort()
                + "/v2/local/search/keyword.json");
    }

    List<String> queries() {
        return queries;
    }

    String authorization() {
        return authorization;
    }

    void close() {
        server.stop(0);
    }
}
