package com.yeogidam.media.extraction.infrastructure;

import com.yeogidam.media.extraction.domain.PlaceSearchHint;
import com.yeogidam.media.extraction.exception.ExtractionFailedException;
import com.yeogidam.media.extraction.service.DomesticFallbackPlaceSearcher;
import com.yeogidam.place.domain.CountryCode;
import com.yeogidam.place.domain.Place;
import java.util.List;
import java.util.Optional;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

/**
 * 카카오가 찾지 못한 국내 장소 단서를 Google Places에서 한국(KR) 안으로 한 번 더 찾는다.
 * 카카오 로컬 API는 카카오맵 웹에 있는 가게도 검색에서 돌려주지 않을 때가 있어서, 이런 가게를 Google에서 찾는다.
 * Google 검색은 비슷한 이름을 넉넉히 돌려주므로, 카카오 결과와 같은 기준(DomesticPlaceMatcher)으로 이름과 주소를 확인해 붙인다.
 * 해외 검색의 다지점 규칙은 쓰지 않는다. 국내 결과에서는 덕수궁이나 성심당 본점 같은 단일 장소도 같은 이름이 둘 이상 나와서 막히기 때문이다.
 */
@Slf4j
@Component
public class GoogleDomesticPlaceSearcher implements DomesticFallbackPlaceSearcher {

    private final GooglePlaceCandidateFinder candidateFinder;
    private final SearchAreaFinder areaFinder;

    public GoogleDomesticPlaceSearcher(GooglePlacesClient client, SearchAreaFinder areaFinder) {
        this.candidateFinder = new GooglePlaceCandidateFinder(client);
        this.areaFinder = areaFinder;
    }

    @Override
    public List<Place> search(PlaceSearchHint hint) {
        List<Place> candidates = candidateFinder.findCandidates(hint, CountryCode.KOREA.value());
        if (candidates.isEmpty()) {
            return List.of();
        }
        List<Place> matched = findArea(hint)
                .map(area -> new DomesticPlaceMatcher(hint, area))
                .flatMap(matcher -> findMatch(matcher, candidates))
                .stream()
                .toList();
        if (matched.isEmpty()) {
            log.info("Google이 찾은 국내 장소의 이름과 주소가 단서와 달라 넣지 않습니다. 단서={}, 첫 결과={}",
                    hint.nameInCaption(), candidates.getFirst().profile().name().value());
        }
        return matched;
    }

    // 위치를 확인하지 못한 채 붙이면 다른 지점이 붙을 수 있고, 예외를 넘기면 이미 찾은 다른 장소까지 잃는다. 이 단서만 못 찾은 것으로 둔다.
    private Optional<SearchArea> findArea(PlaceSearchHint hint) {
        try {
            return Optional.of(areaFinder.find(hint));
        } catch (ExtractionFailedException exception) {
            log.error("위치 단서를 확인하지 못해 Google이 찾은 장소를 넣지 않습니다. 단서={}", hint.nameInCaption(), exception);
            return Optional.empty();
        }
    }

    private Optional<Place> findMatch(DomesticPlaceMatcher matcher, List<Place> candidates) {
        return matcher.findMatch(candidates)
                .or(() -> matcher.findByShortName(candidates))
                .or(() -> matcher.findOutsideArea(candidates));
    }
}
