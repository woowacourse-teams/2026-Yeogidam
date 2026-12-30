package com.yeogidam.media.extraction.infrastructure;

import java.util.Arrays;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.IntStream;

/** 표기가 조금 다른 가게 이름을 견준다. 띄어 쓴 마지막 낱말이 "점"으로 끝나면 지점 이름으로 본다. */
record ComparableName(String original) {

    private static final int MIN_CONTAINED_LENGTH = 3;
    private static final int MIN_TYPO_LENGTH = 4;
    private static final int MAX_TYPO_DISTANCE = 1;

    // "속초시장"과 "속초관광수산시장"처럼 가운데를 줄인 이름을 볼 때 앞뒤에 남아야 하는 글자 수
    private static final int MIN_ABBREVIATED_PART = 2;
    private static final int MIN_COMMON_LETTER_LENGTH = 4;
    private static final double MIN_COMMON_LETTER_RATIO = 0.7;
    private static final int MIN_CATEGORIZED_LENGTH = 2;
    private static final String BRANCH_SUFFIX = "점";
    private static final String MAIN_BRANCH = "본";
    private static final Pattern HANGUL = Pattern.compile("[가-힣]");
    private static final Pattern LATIN = Pattern.compile("[a-z]");

    // 이름 끝에 붙어 무슨 가게인지 알려 주는 말. 카카오 업종 이름에도 쓰이는 말만 둔다.
    private static final Pattern CATEGORY_END = Pattern.compile(
            "(카페|커피|베이커리|제과|국수|냉면|국밥|순대|갈비|곱창|치킨|피자|햄버거|초밥|펜션|호텔|미용실|서점)$");
    private static final Pattern NOTATION_SEPARATOR = Pattern.compile("\\|");

    /** "슬로보트 | Slowboat"처럼 한글과 영문을 나란히 적은 이름이면 한글, 영문 순으로 나누고, 아니면 그대로 둔다. */
    List<ComparableName> notations() {
        List<ComparableName> notations = Arrays.stream(NOTATION_SEPARATOR.split(original))
                .map(notation -> new ComparableName(notation.strip()))
                .toList();
        if (notations.size() != 2) {
            return List.of(this);
        }
        if (notations.getFirst().isHangulOnly() && notations.getLast().isLatinOnly()) {
            return notations;
        }
        if (notations.getFirst().isLatinOnly() && notations.getLast().isHangulOnly()) {
            return notations.reversed();
        }
        return List.of(this);
    }

    /** 띄어쓰기와 기호만 다르거나, 한쪽이 업종이나 지점을 더 적은 같은 이름인지 본다. */
    boolean isSameNameAs(ComparableName place) {
        String brand = brand();
        String placeBrand = place.brand();
        if (brand.isEmpty() || placeBrand.isEmpty()) {
            return false;
        }
        return brand.equals(placeBrand)
                || normalized().equals(place.normalized())
                || place.contains(this)
                || !branch().isEmpty() && place.startsWithWordsOf(brand)
                || place.isContainedInBrandOf(this)
                || place.normalized().length() >= MIN_CONTAINED_LENGTH && startsWithWordsOf(place.normalized());
    }

    /** 한 글자 오타나 가운데를 줄인 이름인지 본다. 다른 가게와도 우연히 맞을 수 있어 지역이나 주소가 맞을 때만 쓴다. */
    boolean isNearNameOf(ComparableName place) {
        return isAbbreviationOf(place) || place.isAbbreviationOf(this) || hasTypoOf(place);
    }

    /** 낱말 순서가 바뀌거나 몇 글자가 다른 이름인지 본다. 이름만으로는 약한 근거라 건물 주소가 같을 때만 쓴다. */
    boolean sharesMostLettersWith(ComparableName place) {
        String text = normalized();
        String placeText = place.normalized();
        if (text.startsWith(placeText) || placeText.startsWith(text)) {
            return !text.isEmpty() && !placeText.isEmpty();
        }
        int shorter = Math.min(text.length(), placeText.length());
        return shorter >= MIN_COMMON_LETTER_LENGTH && commonLetters(place) >= shorter * MIN_COMMON_LETTER_RATIO;
    }

    /** 긴 쪽 이름의 글자까지 대부분 겹치는지 본다. "인스파이어 몰"처럼 이름의 일부만 겹치는 가게는 맞지 않는다. */
    boolean hasSimilarLettersTo(ComparableName place) {
        int longer = Math.max(normalized().length(), place.normalized().length());
        return longer >= MIN_COMMON_LETTER_LENGTH && commonLetters(place) >= longer * MIN_COMMON_LETTER_RATIO;
    }

    /**
     * 이 이름에 적힌 지점과 다른 지점인지 본다. 어느 한쪽이라도 지점을 적지 않았으면 다르다고 하지 않는다.
     * 영문 원문을 한글로 바로잡은 이름처럼 브랜드 표기가 다르면 brandName의 브랜드 뒤를 지점으로 읽는다.
     */
    boolean hasDifferentBranchFrom(ComparableName place, ComparableName brandName) {
        String branch = branch();
        String placeBranch = place.branchAfter(brandName.brand());
        if (branch.isEmpty() || placeBranch.isEmpty()) {
            return false;
        }
        return !branch.contains(placeBranch) && !placeBranch.contains(branch);
    }

    boolean hasSameBrandAs(ComparableName other) {
        return !brand().isEmpty() && brand().equals(other.brand());
    }

    /** "오밀"과 "오밀베이커리"처럼 다른 이름이 이 이름 뒤에 자기 업종만 붙인 것인지 본다. */
    boolean isFollowedByCategoryIn(ComparableName other, String category) {
        String brand = brand();
        String otherBrand = other.brand();
        if (category == null || brand.length() < MIN_CATEGORIZED_LENGTH || !otherBrand.startsWith(brand)) {
            return false;
        }
        String rest = otherBrand.substring(brand.length());
        return rest.length() >= MIN_CATEGORIZED_LENGTH
                && new ComparableName(category).normalized().contains(rest);
    }

    /** "콩코드 베이커리"와 커피전문점처럼, 이름 끝에 적은 업종이 등록된 업종과 다른지 본다. 업종을 적지 않았으면 다르다고 하지 않는다. */
    boolean hasOtherCategoryThan(String category) {
        Matcher matcher = CATEGORY_END.matcher(brand());
        return matcher.find()
                && (category == null || !new ComparableName(category).normalized().contains(matcher.group(1)));
    }

    boolean hasBranch() {
        return !branch().isEmpty();
    }

    boolean isMainBranchOf(ComparableName other) {
        return hasSameBrandAs(other) && branch().equals(MAIN_BRANCH);
    }

    boolean hasBranchAfter(ComparableName other) {
        return !branchAfter(other.normalized()).isEmpty();
    }

    ComparableName withoutBranch() {
        List<String> words = originalWords();
        if (!endsWithBranch(words)) {
            return this;
        }
        return new ComparableName(String.join(" ", words.subList(0, words.size() - 1)));
    }

    /** 띄어 쓴 자리와 상관없이 이름에 들어 있는 낱말을 뺀다. */
    ComparableName withoutParts(List<String> excluded) {
        String remaining = normalized();
        for (String part : excluded) {
            remaining = remaining.replace(new ComparableName(part).normalized(), "");
        }
        return new ComparableName(remaining);
    }

    ComparableName withoutWords(List<String> excluded) {
        List<String> remaining = originalWords().stream()
                .filter(word -> !excluded.contains(word))
                .toList();
        return new ComparableName(String.join(" ", remaining));
    }

    String normalized() {
        return GooglePlaceCandidateFinder.normalize(original);
    }

    private boolean startsWithWordsOf(String brand) {
        List<String> words = words();
        return IntStream.rangeClosed(1, words.size())
                .mapToObj(count -> String.join("", words.subList(0, count)))
                .anyMatch(brand::equals);
    }

    // "안양 엔터식스"가 "엔터식스 안양역점"을 품은 것처럼 보이지 않도록, 지점을 적은 이름은 제외한다
    private boolean isContainedInBrandOf(ComparableName other) {
        return branch().isEmpty()
                && normalized().length() >= MIN_CONTAINED_LENGTH
                && other.brand().contains(normalized());
    }

    // 두 글자 이하 이름은 다른 이름에 우연히 들어가기 쉬워, 낱말 하나와 같을 때만 품은 것으로 본다
    private boolean contains(ComparableName other) {
        String text = other.normalized();
        if (text.length() < MIN_CONTAINED_LENGTH) {
            return words().contains(text);
        }
        return normalized().contains(text);
    }

    private boolean hasTypoOf(ComparableName other) {
        String brand = brand();
        String otherBrand = other.brand();
        return Math.min(brand.length(), otherBrand.length()) >= MIN_TYPO_LENGTH
                && EditDistance.between(brand, otherBrand) <= MAX_TYPO_DISTANCE;
    }

    private long commonLetters(ComparableName other) {
        String text = normalized();
        String otherText = other.normalized();
        return text.chars()
                .distinct()
                .mapToLong(letter -> Math.min(count(text, letter), count(otherText, letter)))
                .sum();
    }

    private long count(String text, int letter) {
        return text.chars()
                .filter(value -> value == letter)
                .count();
    }

    private boolean isAbbreviationOf(ComparableName other) {
        String text = normalized();
        String longer = other.normalized();
        if (text.length() >= longer.length()) {
            return false;
        }
        for (int split = MIN_ABBREVIATED_PART; split <= text.length() - MIN_ABBREVIATED_PART; split++) {
            if (longer.startsWith(text.substring(0, split)) && longer.endsWith(text.substring(split))) {
                return true;
            }
        }
        return false;
    }

    private String brand() {
        return withoutBranch().normalized();
    }

    private String branch() {
        List<String> words = originalWords();
        if (!endsWithBranch(words)) {
            return "";
        }
        return withoutBranchSuffix(new ComparableName(words.getLast()).normalized());
    }

    // "파이프그라운드 한남"처럼 "점"을 적지 않은 지점도 알아보도록, 브랜드 뒤에 남는 글자를 지점으로 본다
    private String branchAfter(String brand) {
        String text = normalized();
        if (!brand.isEmpty() && text.startsWith(brand)) {
            return withoutBranchSuffix(text.substring(brand.length()));
        }
        return branch();
    }

    private String withoutBranchSuffix(String value) {
        if (value.endsWith(BRANCH_SUFFIX)) {
            return value.substring(0, value.length() - BRANCH_SUFFIX.length());
        }
        return value;
    }

    private boolean endsWithBranch(List<String> words) {
        return words.size() > 1 && words.getLast().endsWith(BRANCH_SUFFIX);
    }

    private List<String> originalWords() {
        return Arrays.asList(original.strip().split("\\s+"));
    }

    private List<String> words() {
        return originalWords().stream()
                .map(word -> new ComparableName(word).normalized())
                .toList();
    }

    private boolean isLatinOnly() {
        return LATIN.matcher(normalized()).find() && !HANGUL.matcher(normalized()).find();
    }

    private boolean isHangulOnly() {
        return HANGUL.matcher(normalized()).find() && !LATIN.matcher(normalized()).find();
    }
}
