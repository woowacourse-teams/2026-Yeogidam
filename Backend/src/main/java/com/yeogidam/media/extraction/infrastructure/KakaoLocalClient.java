package com.yeogidam.media.extraction.infrastructure;

import com.yeogidam.media.extraction.config.KakaoLocalProperties;
import com.yeogidam.media.extraction.domain.ExtractionFailureReason;
import com.yeogidam.media.extraction.exception.ExtractionFailedException;
import com.yeogidam.place.domain.Address;
import com.yeogidam.place.domain.Coordinate;
import com.yeogidam.place.domain.Place;
import com.yeogidam.place.domain.PlaceExternalSource;
import com.yeogidam.place.domain.PlaceName;
import com.yeogidam.place.domain.PlaceProfile;
import com.yeogidam.place.domain.PlaceThumbnail;
import java.math.BigDecimal;
import java.net.URI;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.util.UriComponentsBuilder;
import tools.jackson.databind.JsonNode;

/** 카카오 로컬 API의 키워드 검색과 주소 검색을 부르고 결과를 장소와 좌표로 바꾼다. */
@Component
@RequiredArgsConstructor
public class KakaoLocalClient {

    private static final URI API_ENDPOINT = URI.create("https://dapi.kakao.com/v2/local/search/keyword.json");
    private static final int PAGE_SIZE = 15;
    private static final int ADDRESS_PAGE_SIZE = 30;

    private final RestClient restClient;
    private final KakaoLocalProperties properties;
    private final URI apiEndpoint;

    @Autowired
    public KakaoLocalClient(
            @Qualifier("kakaoLocalRestClient") RestClient restClient,
            KakaoLocalProperties properties
    ) {
        this(restClient, properties, API_ENDPOINT);
    }

    List<Place> searchPlaces(String query) {
        return searchPlaces(query, PAGE_SIZE);
    }

    List<Place> searchPlaces(String query, int size) {
        return readPlaces(request(keywordUri(query, size)
                .build()
                .encode()
                .toUri()).path("documents"));
    }

    // 좌표 반경 안으로 결과를 좁힌다. 같은 이름의 다른 도시 지점이 먼저 오는 일을 막는다.
    // 정렬은 카카오 기본값(정확도)을 둔다. 거리순으로 바꾸면 같은 건물의 다른 가게가 앞에 오는 일이 있었다.
    List<Place> searchPlacesNear(
            String query,
            Coordinate center,
            int radiusMeters
    ) {
        return readPlaces(request(keywordUri(query, PAGE_SIZE)
                .queryParam("x", center.longitude().toPlainString())
                .queryParam("y", center.latitude().toPlainString())
                .queryParam("radius", radiusMeters)
                .build()
                .encode()
                .toUri()).path("documents"));
    }

    /** 주소 검색은 키워드 검색과 같은 경로 아래의 address.json이다. 시나 군이 빠진 주소는 여러 도시의 주소를 함께 준다. */
    List<KakaoAddress> findAddresses(String address) {
        URI uri = UriComponentsBuilder.fromUri(apiEndpoint.resolve("address.json"))
                .queryParam("query", address)
                .queryParam("size", ADDRESS_PAGE_SIZE)
                .build()
                .encode()
                .toUri();
        List<KakaoAddress> addresses = new ArrayList<>();
        for (JsonNode document : request(uri).path("documents")) {
            String name = optional(document, "address_name");
            String latitude = optional(document, "y");
            String longitude = optional(document, "x");
            if (name != null && latitude != null && longitude != null) {
                addresses.add(new KakaoAddress(
                        name, new Coordinate(new BigDecimal(latitude), new BigDecimal(longitude))));
            }
        }
        return List.copyOf(addresses);
    }

    private UriComponentsBuilder keywordUri(String query, int size) {
        return UriComponentsBuilder.fromUri(apiEndpoint)
                .queryParam("query", query)
                .queryParam("size", size)
                .queryParam("page", 1);
    }

    private JsonNode request(URI uri) {
        try {
            JsonNode response = restClient.get()
                    .uri(uri)
                    .header("Authorization", "KakaoAK " + properties.apiKey())
                    .retrieve()
                    .body(JsonNode.class);
            if (response == null || !response.path("documents").isArray()) {
                throw new ExtractionFailedException(ExtractionFailureReason.PROCESSING_FAILED);
            }
            return response;
        } catch (RestClientException exception) {
            throw new ExtractionFailedException(ExtractionFailureReason.PROCESSING_FAILED, exception);
        }
    }

    private List<Place> readPlaces(JsonNode documents) {
        Map<String, Place> places = new LinkedHashMap<>();

        for (JsonNode document : documents) {
            readPlace(document)
                    .ifPresent(place -> places.putIfAbsent(place.externalSource().placeId(), place));
        }
        if (!documents.isEmpty() && places.isEmpty()) {
            throw new ExtractionFailedException(ExtractionFailureReason.PROCESSING_FAILED);
        }
        return List.copyOf(places.values());
    }

    private Optional<Place> readPlace(JsonNode document) {
        try {
            PlaceExternalSource externalSource = PlaceExternalSource.kakao(
                    required(document, "id"), optional(document, "place_url"));

            PlaceProfile profile =
                    new PlaceProfile(
                            new PlaceName(
                                    required(document, "place_name")
                            ),
                            new Address(
                                    required(document, "address_name"),
                                    optional(document, "road_address_name")
                            ),
                            new Coordinate(
                                    new BigDecimal(
                                            required(document, "y")
                                    ),
                                    new BigDecimal(
                                            required(document, "x")
                                    )
                            ),
                            optional(document, "category_name"),
                            optional(document, "phone"),
                            new PlaceThumbnail(null, null)
                    );
            return Optional.of(new Place(null, externalSource, profile));
        } catch (IllegalArgumentException exception) {
            return Optional.empty();
        }
    }

    private String required(JsonNode document, String field) {
        String value = optional(document, field);

        if (value == null) {
            throw new IllegalArgumentException("카카오 장소 검색 결과의 필수 필드가 비어 있습니다: " + field);
        }
        return value;
    }

    private String optional(JsonNode document, String field) {
        String value = document.path(field).asString();
        if (value == null || value.isBlank()) {
            return null;
        }
        return value;
    }

    /** 카카오가 표준 표기로 바꾼 주소와 그 좌표. */
    record KakaoAddress(String name, Coordinate coordinate) {
    }
}
