package com.yeogidam.media.extraction.eval;

import static org.junit.jupiter.api.Assumptions.assumeTrue;

import com.yeogidam.media.extraction.eval.EvalPipeline.PipelineRun;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Predicate;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

/**
 * 국내 골든셋(eval/golden/domestic-cases.csv)을 운영 인프라 클래스로 한 번 돌려 점수 두 가지를 쓴다.
 * Gemini 단계 점수는 저장된 단서를, 최종 점수는 붙은 장소를 정답과 견준다. Gemini는 게시물마다 운영과 같은 횟수만 부른다.
 * 외부 API를 부르므로 `./gradlew evalTest --no-daemon --tests '*.DomesticGoldenSetEvalTest'`로만 돌린다.
 * `-Deval.cases=G1-01,G4-03`처럼 몇 건만 돌리면 원시 결과만 남기고 채점표는 덮어쓰지 않는다.
 */
@Tag("eval")
class DomesticGoldenSetEvalTest {

    private static final Path CASES_FILE = Path.of("eval/golden/domestic-cases.csv");
    private static final Path RESULTS_DIR = Path.of("eval/results");
    private static final Path SUMMARY_FILE = RESULTS_DIR.resolve("domestic-summary.md");
    private static final Path RAW_FILE = RESULTS_DIR.resolve("domestic.json");
    private static final Path PARTIAL_RAW_FILE = Path.of("build/eval/domestic-partial.json");
    private static final String ENV_FILES = System.getProperty("eval.env-file", ".env");
    private static final long PAUSE_BETWEEN_CASES_MILLIS = 1_000;

    @Test
    void 국내_골든셋을_운영_빈으로_돌려_점수_두_가지를_쓴다() throws IOException {
        Map<String, String> env = EvalPipeline.readEnv(ENV_FILES);
        assumeTrue(EvalPipeline.canRunWith(env), ".env에 GEMINI_API_KEY와 KAKAO_CLIENT_ID가 있어야 돌릴 수 있습니다");
        EvalPipeline pipeline = EvalPipeline.from(env);
        String only = System.getProperty("eval.cases", "");
        List<DomesticGoldenCase> cases = selectCases(only);
        Path rawFile = RAW_FILE;
        if (!only.isBlank()) {
            rawFile = PARTIAL_RAW_FILE;
        }

        List<DomesticCaseRun> runs = new ArrayList<>();
        for (DomesticGoldenCase goldenCase : cases) {
            long started = System.currentTimeMillis();
            PipelineRun run = pipeline.run(goldenCase.url());
            runs.add(DomesticCaseRun.from(goldenCase, run, (System.currentTimeMillis() - started) / 1000.0));
            writeRaw(rawFile, env.get("GEMINI_MODEL"), runs);
            System.out.println(runs.getLast().line());
            pause();
        }
        if (!only.isBlank()) {
            return;   // 몇 건만 돌린 결과로 전체 채점표를 덮어쓰지 않는다
        }
        Files.writeString(SUMMARY_FILE, new DomesticScoreReport(runs).render(env.get("GEMINI_MODEL"), now()));
        System.out.println("채점표: " + SUMMARY_FILE.toAbsolutePath());
    }

    private List<DomesticGoldenCase> selectCases(String only) throws IOException {
        List<DomesticGoldenCase> cases = DomesticGoldenCase.readAll(CASES_FILE);
        if (only.isBlank()) {
            return cases;
        }
        List<String> caseIds = List.of(only.split(","));
        List<DomesticGoldenCase> selected = cases.stream()
                .filter(goldenCase -> caseIds.contains(goldenCase.caseId()))
                .toList();
        if (selected.isEmpty()) {
            throw new IllegalArgumentException("평가할 골든셋 사례가 없습니다: " + only);
        }
        return selected;
    }

    private void writeRaw(
            Path file,
            String model,
            List<DomesticCaseRun> runs
    ) throws IOException {
        Files.createDirectories(file.getParent());
        Map<String, Object> record = new LinkedHashMap<>();
        record.put("schemaVersion", 1);
        record.put("runner", "java-operational-domestic");
        record.put("recordedAt", Instant.now().toString());
        record.put("model", model);
        List<Map<String, Object>> rows = runs.stream()
                .map(DomesticCaseRun::toRaw)
                .toList();
        record.put("rows", rows);
        JsonMapper mapper = JsonMapper.builder().build();
        Files.writeString(file, mapper.writerWithDefaultPrettyPrinter().writeValueAsString(record) + "\n");
    }

    private String now() {
        return LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm"));
    }

    private void pause() {
        try {
            Thread.sleep(PAUSE_BETWEEN_CASES_MILLIS);
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
        }
    }

    /** 게시물 한 건의 실행 기록과 점수. */
    record DomesticCaseRun(DomesticCaseScore score, PipelineRun run, List<String> placeNames, double seconds) {

        static DomesticCaseRun from(
                DomesticGoldenCase goldenCase,
                PipelineRun run,
                double seconds
        ) {
            List<String> placeNames = run.places().stream()
                    .map(place -> place.profile().name().value())
                    .toList();
            return new DomesticCaseRun(DomesticCaseScore.from(goldenCase, run), run, placeNames, seconds);
        }

        Map<String, Object> toRaw() {
            Map<String, Object> raw = new LinkedHashMap<>();
            raw.put("caseId", score.goldenCase().caseId());
            raw.put("url", score.goldenCase().url());
            raw.put("stage", run.stage());
            raw.put("path", run.path());
            raw.put("seconds", seconds);
            raw.put("hints", run.hints());
            raw.put("predictedPlaceIds", score.predictedPlaceIds());
            raw.put("predictedPlaceNames", placeNames);
            raw.put("geminiVerdict", score.geminiVerdict());
            raw.put("finalPassed", score.isFinalPassed());
            return raw;
        }

        String line() {
            return String.format("%s Gemini 단계 %s / 최종 통과 %s / 붙은 장소 %s / %s / 경로 %s %.0f초 / 단서 %s",
                    score.goldenCase().caseId(), score.geminiVerdict(), score.isFinalPassed(), placeNames, run.stage(),
                    run.path(), seconds, score.extractedNameText());
        }
    }

    /** 유형별로 나눈 채점표. */
    record DomesticScoreReport(List<DomesticCaseRun> runs) {

        String render(String model, String recordedAt) {
            StringBuilder out = new StringBuilder();
            out.append("# 국내 골든셋 채점 결과\n\n");
            out.append(String.format("갱신 %s, 모델 %s. 실행 %d건이다. 원시 결과는 `domestic.json`에 있다.%n%n",
                    recordedAt, model, runs.size()));
            out.append("게시물마다 전체 흐름을 한 번 돌리고 점수 두 가지를 뽑았다. ");
            out.append("Gemini 단계는 뽑은 이름이 정답 이름과 같은지, 최종은 붙은 장소가 정답 장소와 같은지 본다. ");
            out.append("지도에 없는 곳을 담은 게시물은 이름을 채점하지 않으므로 Gemini 단계 분모에서 뺀다. ");
            out.append("장소 ID는 지도 제공자까지 같아야 맞으므로 카카오가 정답인 가게를 Google이 붙이면 틀린 것으로 센다.\n\n");
            out.append("| 유형 | 건수 | Gemini 단계 통과 | 지점만 다름 | 최종 통과 |\n");
            out.append("|---|---|---|---|---|\n");
            typeNames().forEach((typeNo, typeName) -> out.append(row(typeNo + ". " + typeName, ofType(typeNo))));
            out.append(row("전체", runs)).append("\n");
            out.append("## 통과하지 못한 게시물\n\n");
            runs.stream()
                    .filter(run -> run.score().hasProblem())
                    .forEach(run -> out.append(String.format("- %s%n", run.line())));
            return out.toString();
        }

        private Map<Integer, String> typeNames() {
            Map<Integer, String> names = new LinkedHashMap<>();
            runs.stream()
                    .map(run -> run.score().goldenCase())
                    .forEach(goldenCase -> names.putIfAbsent(goldenCase.typeNo(), goldenCase.typeName()));
            return names;
        }

        private List<DomesticCaseRun> ofType(int typeNo) {
            return runs.stream()
                    .filter(run -> run.score().goldenCase().isTypeOf(typeNo))
                    .toList();
        }

        private String row(String label, List<DomesticCaseRun> rows) {
            return String.format("| %s | %d | %d/%d | %d | %d/%d |%n", label, rows.size(),
                    countOf(rows, DomesticCaseScore::isGeminiPassed), countOf(rows, DomesticCaseScore::isGeminiScored),
                    countOf(rows, DomesticCaseScore::isBranchOnly),
                    countOf(rows, DomesticCaseScore::isFinalPassed), rows.size());
        }

        private long countOf(List<DomesticCaseRun> rows, Predicate<DomesticCaseScore> condition) {
            return rows.stream()
                    .map(DomesticCaseRun::score)
                    .filter(condition)
                    .count();
        }
    }
}
