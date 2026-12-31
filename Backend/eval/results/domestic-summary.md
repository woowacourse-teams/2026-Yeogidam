# 국내 골든셋 채점 결과

갱신 2026-12-29 16:56, 모델 gemini-3.5-flash-lite. 실행 40건이다. 원시 결과는 `domestic.json`에 있다.

게시물마다 전체 흐름을 한 번 돌리고 점수 두 가지를 뽑았다. Gemini 단계는 뽑은 이름이 정답 이름과 같은지, 최종은 붙은 장소가 정답 장소와 같은지 본다. 지도에 없는 곳을 담은 게시물은 이름을 채점하지 않으므로 Gemini 단계 분모에서 뺀다. 장소 ID는 지도 제공자까지 같아야 맞으므로 카카오가 정답인 가게를 Google이 붙이면 틀린 것으로 센다.

| 유형 | 건수 | Gemini 단계 통과 | 지점만 다름 | 최종 통과 |
|---|---|---|---|---|
| 1. 한 곳, 이름과 주소 있음 | 5 | 5/5 | 0 | 5/5 |
| 2. 한 곳, 이름만 있음 | 5 | 5/5 | 0 | 5/5 |
| 3. 여러 곳, 이름과 주소 있음 | 5 | 5/5 | 0 | 5/5 |
| 4. 여러 곳, 이름만 있음 | 5 | 5/5 | 0 | 5/5 |
| 5. 한 곳, 캡션에 이름 없음 | 5 | 3/5 | 1 | 4/5 |
| 6. 이름을 댓글, DM, 프로필로만 안내 | 5 | 4/5 | 0 | 4/5 |
| 7. 장소 소개가 아님 | 5 | 5/5 | 0 | 5/5 |
| 8. 여러 곳, 캡션에 이름 없음 | 5 | 4/5 | 0 | 5/5 |
| 전체 | 40 | 36/40 | 1 | 38/40 |

## 통과하지 못한 게시물

- G5-02 Gemini 단계 BRANCH_ONLY / 최종 통과 true / 붙은 장소 [민낙지 성포점] / ok / 경로 캡션→첨부 26초 / 단서 민낙지
- G5-03 Gemini 단계 FAIL / 최종 통과 false / 붙은 장소 [] / 처리 실패: 장소 정보를 처리하지 못했어요 <- 503 Service Unavailable: "{<EOL>  "error": {<EOL>    "code": 503,<EOL>    "message": "This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later.",<EOL>    "status": "UNAVAILABLE"<EOL>  }<EOL>}<EOL>" / 경로 캡션→첨부 19초 / 단서 (없음)
- G6-05 Gemini 단계 FAIL / 최종 통과 false / 붙은 장소 [] / 처리 실패: 장소 정보를 처리하지 못했어요 <- 503 Service Unavailable: "{<EOL>  "error": {<EOL>    "code": 503,<EOL>    "message": "This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later.",<EOL>    "status": "UNAVAILABLE"<EOL>  }<EOL>}<EOL>" / 경로 캡션→첨부 31초 / 단서 (없음)
- G8-05 Gemini 단계 FAIL / 최종 통과 true / 붙은 장소 [부뚜막산채돌솥밥, 어여와순두부, 품다올밥상, 새울산식당 북구점, 보리밥집 보리로404, 보성기사식당, 숙이가밥하는날, 예가네황토숯불갈비, 종가돼지국밥, 차양미락, 콩이파리, 효정밥상] / ok / 경로 캡션→첨부 71초 / 단서 부뚜막산채돌솥밥; 어이와순두부; 다올밥상; 새울산식당; 보리밥집 보리로404 -> 보리로404; 보성기사식당; 숙이가밥하는날; 예가네숯불갈비; 종가돼지국밥집 -> 종가돼지국밥; 차양미락; 콩이파리; 효정밥상
