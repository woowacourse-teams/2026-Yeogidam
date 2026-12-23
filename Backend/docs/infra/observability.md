# 운영 관찰과 대응

스프린트 1 요구사항 「운영 관찰과 대응」을 CloudWatch로 채운다. 서버가 무엇을 어디로 보내는지, 서버와 콘솔에서 각각 무엇을 해야 하는지, 알람이 울리면 무엇을 남기는지 적는다. 서버 쪽 스크립트와 설정은 저장소에 있고 콘솔에서 만드는 것(지표 필터, 알람, 대시보드, SNS, Lambda)은 사람이 손으로 만든다. IaC(Infrastructure as Code, 코드로 인프라 관리) 도구는 쓰지 않는다. 공용 계정 때는 붙일 권한이 없었고 2026-12에 팀 계정으로 옮길 때도 쓰지 않기로 했다. 누가 어떤 이름으로 무엇을 만들었는지 남겨야 다음 사람이 같은 것을 또 만들지 않으므로 콘솔 절차를 여기에 적어 둔다.

마지막 갱신 2026-12-23. 인프라를 팀 AWS 계정으로 옮기며 아래 리소스를 같은 이름으로 다시 만들었다. 2026-12-09보다 앞선 날짜가 붙은 기록은 공용 계정에서 한 일이고, 계정이 바뀌어 달라진 전제는 「전제」 절에 적었다. 새 계정에서 만든 날짜는 [current-state.md](current-state.md) 「AWS 리소스 목록」에 있다.

Java Agent와 Alloy 수집은 개발 서버에서만 켜져 있다. 2026-12 계정 이전 때 지표, 로그, 트레이스가 새 모니터링 서버에 들어오는 것을 확인했고 운영 서버에는 Alloy가 없다. 모니터링 서버의 저장소 보존 기간은 2026-11-11에 30일로 변경했다.

## 무엇을 어디로 보내는가

| 대상 | 보내는 방법 | 로그 그룹 또는 네임스페이스 | 스트림 또는 지표 |
| --- | --- | --- | --- |
| 앱 컨테이너 stdout(JSON 한 줄) | Docker `awslogs` 드라이버 (`Infra/scripts/deploy.sh`) | `/yeogidam/<env>/backend` | `backend-blue`, `backend-green` |
| nginx access, error | CloudWatch 에이전트 (`Infra/cloudwatch/agent-app.json.template`) | `/yeogidam/<env>/nginx` | `access`, `error` |
| MySQL slow, error (dev만) | CloudWatch 에이전트 (`Infra/cloudwatch/agent-db.json.template`) | `/yeogidam/dev/mysql` | `slow`, `error` |
| 메모리, 디스크 사용률 (서버 3대) | CloudWatch 에이전트 | `Yeogidam/<env>` | `mem_used_percent`(차원 `InstanceId`), `disk_used_percent`(차원 `InstanceId`, `path`, `fstype`) |
| RDS error, slowquery (prod) | RDS 로그 내보내기 (인스턴스 설정, 2026-10-02) | `/aws/rds/instance/yeogidam-prod-db/error`, `/aws/rds/instance/yeogidam-prod-db/slowquery` | `yeogidam-prod-db` |
| RDS CPU, 연결 수, 남은 저장 공간, 남은 메모리 | RDS 기본 지표 (무료, 1분) | `AWS/RDS` | `CPUUtilization`, `DatabaseConnections`, `FreeStorageSpace`, `FreeableMemory` (차원 `DBInstanceIdentifier`) |
| 앱 로그 (Java Agent 활성화 시) | Java Agent의 OTLP HTTP 전송과 Alloy | Loki | `service_name`, `deployment_environment_name`으로 구분 |
| 앱 메트릭 (Java Agent 활성화 시) | Java Agent와 Alloy의 Prometheus remote write | Prometheus | 환경 레이블 `deployment_environment_name` |
| 앱 트레이스 (Java Agent 활성화 시) | Java Agent와 Alloy의 OTLP gRPC 전송 | Tempo | 리소스 속성 `service.name`, `deployment.environment.name` |

`<env>` 자리에는 `dev`나 `prod`가 들어가는데, 앱은 `SPRING_PROFILES_ACTIVE`의 프로필 이름을, 에이전트는 부트스트랩 스크립트에 넘기는 `ENV_NAME`을 쓴다. 두 이름이 같아서 `deploy.sh`는 환경 변수를 따로 받지 않고 검증을 마친 `EXPECTED_SPRING_PROFILE`로 그룹 이름을 만든다. 변수를 하나 더 두면 두 값이 어긋났을 때 로그가 엉뚱한 환경의 그룹으로 간다.

**CloudWatch로 가는 앱 로그는 Docker가 보낸다.** 앱은 dev와 prod 프로필에서 logstash 형식의 JSON을 stdout으로 내고 컨테이너는 `--log-driver awslogs`로 떠서 JSON 줄을 CloudWatch로 바로 보낸다. 자격 증명은 EC2에 붙은 IAM 역할 `yeogidam-ec2`를 Docker 데몬이 쓰므로 서버에 키를 두지 않는다. Docker는 이중 로깅이 기본이라 서버에도 사본을 남기므로 `docker logs`도 그대로 쓸 수 있다. `BACKEND_LOG_MAX_SIZE`(기본 10m)와 `BACKEND_LOG_MAX_FILE`(기본 3)은 서버에 남는 사본(`cache-max-size`, `cache-max-file`)의 상한일 뿐 CloudWatch 보존 기간과는 관계없다. 블루그린으로 전환하는 동안 컨테이너 두 개가 겹쳐 돌아서 스트림을 `backend-blue`와 `backend-green`으로 나눴다.

**nginx와 MySQL 로그는 에이전트가 파일을 읽는다.** nginx는 호스트 systemd로 돌아 `/var/log/nginx/`에 파일로 남긴다. MySQL은 컨테이너 안에서 `/var/lib/mysql/slow.log`와 `error.log`로 남기는데 호스트에 깔린 에이전트가 컨테이너 안을 볼 수 없어 데이터 볼륨의 호스트 경로 `/var/lib/docker/volumes/yeogidam-mysql-data/_data/`로 읽어 간다. 느린 쿼리는 문장이 여러 줄이라 `# Time:`으로 시작하는 줄을 한 건의 시작으로 본다(`multi_line_start_pattern`).

**CloudWatch 커스텀 지표는 서버당 두 개만 보낸다.** 커스텀 지표는 개당 월 0.3달러라 메모리 사용률과 루트 디스크 사용률만 60초 간격으로 보낸다. `omit_hostname`이 true라 호스트 이름 차원은 빠지고 `mem_used_percent`에는 `InstanceId` 하나가 붙는다. `disk_used_percent`는 `drop_device`가 장치 이름 차원만 빼므로 `InstanceId`에 `path`와 `fstype`이 더 붙는데, `resources`가 `/` 하나라 지표 수는 서버당 1개로 같고 비용 계산도 그대로다. 앱의 actuator `metrics`(커넥션 풀, 힙, 톰캣 스레드)는 서버 안에서 부하 시험할 때 보는 용도이고 CloudWatch로 보내지 않는다.

### requestId로 access 로그와 앱 로그를 잇는다

nginx는 요청마다 만드는 `$request_id`(32자 16진수)를 access 로그의 마지막 필드로 찍고 `proxy_set_header X-Request-Id $request_id`로 앱에 넘긴다. 앱의 `RequestLoggingFilter`는 헤더 값을 MDC `requestId`로 넣어 요청 안에서 찍히는 모든 로그 줄의 최상위 키로 실리게 하고 요청이 끝나면 `httpMethod`, `path`, `status`, `durationMs`를 붙인 한 줄을 남기며 응답 헤더 `X-Request-Id`로도 돌려준다. 그래서 클라이언트가 문의할 때 응답 헤더의 requestId를 받으면 nginx가 본 요청과 앱이 남긴 로그를 같은 값으로 찾을 수 있다. 클라이언트가 보낸 `X-Request-Id`는 nginx에서 덮이므로 값은 언제나 nginx가 정한다.

추출 로그의 `requestToMetadataMs`는 요청 필터가 계측을 시작한 시각부터 캡션과 썸네일 저장이 끝날 때까지를
직접 잰 값이다. 큐 등록 시 요청 시작 시각을 복사하므로, 공유 요청이 먼저 끝나도 추출 작업에서 사용할 수 있다.
`METADATA_STORED`와 최종 성공·실패 로그에 같은 값을 남긴다. 요청 문맥이 없거나 메타데이터 저장 전에 실패하면
이 필드를 생략한다. 앱의 후속 조회와 화면 표시까지 걸리는 시간은 포함하지 않는다.

`sinceQueuedMs`는 큐 등록부터 메타데이터 저장까지이며, `durationMs`는 요청 필터의 계측 시작부터 요청 처리
종료까지다. 큐 등록 이후 요청 처리 종료까지가 겹치므로 두 값을 더해 전체 시간을 계산하지 않는다.
`totalMs`는 기존처럼 큐 등록부터 추출 완료까지의 시간이다.

찾을 때는 Logs Insights에서 `/yeogidam/<env>/nginx`와 `/yeogidam/<env>/backend` 두 그룹을 함께 고르고 아래 쿼리를 돌린다. access 로그는 평문이고 앱 로그는 JSON이지만 둘 다 본문에 같은 문자열이 있어 `@message` 검색 하나로 두 쪽이 다 나온다.

```
fields @timestamp, @log, @message
| filter @message like "<requestId>"
| sort @timestamp asc
```

앱 로그만 볼 때는 JSON 키를 바로 쓴다.

```
fields @timestamp, level, message, httpMethod, path, status, durationMs
| filter requestId = "<requestId>"
| sort @timestamp asc
```

## Java Agent와 Alloy 수집 준비

앱 이미지에는 Java Agent가 포함되며 기본값은 `OTEL_JAVAAGENT_ENABLED=false`이다.
활성화할 서버의 `backend.env`에서 `OTEL_JAVAAGENT_ENABLED=true`로 바꾸고 컨테이너를 재생성한다.
서비스 이름 `yeogidam-backend`, 전송 주소 `http://alloy:4318`, 프로토콜 `http/protobuf`는 이미지의
기본값이며 필요하면 env 파일에서 덮어쓸 수 있다. 리소스 속성 `deployment.environment.name`은
배포와 수동 재시작 스크립트가 검증한 프로필로 주입하며, 기존의 다른 리소스 속성은 보존한다.
기존 `OTEL_SDK_DISABLED=true`가 남아 있으면 제거하거나 `false`로 바꿔야 한다.

Alloy는 같은 서버의 `yeogidam-observability` 네트워크에서 수신하고, `/opt/yeogidam/alloy.env`의
`LOKI_OTLP_ENDPOINT`, `PROMETHEUS_REMOTE_WRITE_URL`, `TEMPO_OTLP_ENDPOINT`,
`MONITOR_AUTHORIZATION`으로 모니터링 서버에 전송한다. Compose의 외부 네트워크는 시작 전에 만들어야 한다.
개발과 운영 모두 서버에 복사한 `restart-backend.sh`를 갱신해야 앱 재생성이나 롤백 후에도 네트워크가 연결된다.

설치, env 형식, 시작, 재생성, 중지와 저장 확인은 [Alloy 운영 절차](../../../Infra/alloy/README.md)를 따른다.
개발에서 실제 저장과 블루그린 배포 중 메모리를 확인한 뒤 운영을 켠다. 현재 PR은 수집 경로를 추가하며,
기존 CloudWatch 수집과 알람은 유지한다. 앞 절의 `requestId` 검색은 CloudWatch 기준이며,
Java Agent도 `requestId`, `httpMethod`, `path`, `status`, `durationMs`를 MDC에서 수집해 Loki로 전달한다.
`requestId`는 요청 시작부터, 나머지 네 항목은 요청 종료 로그를 남길 때 MDC에 들어간다.
따라서 각 로그에는 그 시점에 존재하는 항목만 담긴다. 새 이미지 배포와 에이전트 활성화 후 실제 저장을 확인한다.

### 로그와 트레이스 보존 기간

2026-11-11 22:45(KST)에 모니터링 서버의 Loki, Tempo와 Prometheus 보존 기간을 7일에서 30일로
변경했다. Prometheus의 5GiB 크기 제한은 유지했다. 아래 값은 설정 파일뿐 아니라 실행 중인
서비스의 설정 API로 확인했다. CloudWatch 로그의 1개월 보존과는 별개다.

| 대상 | 모니터링 서버 설정 파일 | 설정 | 보존 기간 |
| --- | --- | --- | --- |
| Loki 로그 | `/opt/yeogidam/monitoring/loki/loki.yaml` | `limits_config.retention_period: 720h`, `compactor.retention_enabled: true` | 30일 |
| Tempo 트레이스 | `/opt/yeogidam/monitoring/tempo/tempo.yaml` | `overrides.defaults.compaction.block_retention: 720h` | 30일 |
| Prometheus 메트릭 | `/opt/yeogidam/monitoring/prometheus/prometheus.yml` | `storage.tsdb.retention.time: 30d`, `storage.tsdb.retention.size: 5GB` | 30일 또는 5GiB 중 먼저 도달하는 기준 |

Prometheus v3.15.1은 위 YAML의 `5GB`를 5GiB(5,368,709,120바이트)로 해석하며 실행 API에서도
`30d or 5GiB`로 확인했다. 크기 제한에 먼저 도달하면 30일보다 오래되지 않은 데이터도 삭제될 수 있다.
기간 확대는 이미 삭제된 기록을 복구하지 않으며, 30일이 지난 뒤 실제 삭제되는 동작까지 확인한 것은 아니다.

원본 설정과 변경 후보, 파일 해시와 서비스별 적용 기록은 서버의 다음 디렉터리에 보관했다.

```text
/opt/yeogidam/monitoring/backups/retention-30d-20261111T134023Z/
```

이 디렉터리는 공용 계정의 모니터링 서버에 있었다. 2026-12에 팀 계정으로 옮길 때 `backups/`는 가져오지 않았으므로 새 서버에는 없다.

Loki 3.7.9, Tempo 3.1.1과 Prometheus 3.15.1의 동일 버전 도구로 원본과 후보 설정을 검사했다.
파일 단위 bind mount가 변경 내용을 보도록 기존 파일에 내용을 반영한 뒤 Prometheus는 `SIGHUP`으로
재로딩하고 Loki와 Tempo는 순서대로 재시작했다. 세 서비스의 준비 상태 HTTP 200, 실행 설정의
30일 보존과 동일한 데이터 볼륨 유지를 확인했다. Prometheus의 `TSDB retention updated` 로그에서도
`duration=30d size=5GiB`를 확인했다.

적용 후 디스크는 19.93GiB 중 약 4.35GiB 사용, 약 15.58GiB 여유(사용률 22%)다.
적용 전 7일치 Prometheus 블록은 하루 약 19MiB를 생성했으며 같은 수집량이면 30일에 약 0.6GiB로
예상한다. Loki와 Tempo의 수신량은 로그 3건과 스팬 1건뿐이어서 앱 수집 활성화 후 용량을
예측할 근거는 부족하다. 활성화 후 24~48시간의 새 데이터 생성량과 디스크 여유를 확인한다.
보존 기간이 지난 데이터가 삭제될 수 있으므로 디스크 순증가량만으로 수집량을 판단하지 않는다.

보존 기간은 Alloy가 아니라 각 저장소의 설정에서 관리한다. 서버 설정을 변경할 때는 이 표도 갱신한다.

## 트레이스 쿼리 문자열 제거

소셜 로그인 콜백에는 인가 코드와 state가 쿼리 문자열로 들어온다.
`config.alloy`는 batch에서 나온 트레이스에서 `/actuator/`로 시작하는 `url.path`의 스팬을 제외한다.
나머지 트레이스는 `transform.scrub`에서 `url.query`를 삭제한 뒤 Tempo로 전달한다.
쿼리 제거는 모든 경로의 트레이스에 적용하며, 헬스체크 필터는 개별 스팬에만 적용한다.
로그, 메트릭과 나머지 트레이스 속성은 변경하지 않는다. 서버 적용과 기존 기록 삭제는 별도다.

## 전제

- **IAM 역할.** 네 EC2(`yeogidam-dev`, `yeogidam-dev-db`, `yeogidam-prod`, `yeogidam-monitoring`) 모두 역할 `yeogidam-ec2`가 붙어 있다. 관리형 정책 `CloudWatchAgentServerPolicy`에 CloudWatch 쓰기 권한이 있고 Docker `awslogs` 드라이버와 에이전트가 같은 역할로 붙는다. 공용 계정 때는 여러 팀이 같이 쓰는 `ec2-project`였다.
- **태그.** 팀 계정에서는 만드는 모든 것에 `ProjectTeam=yeogidam` 하나를 단다. 리소스를 지우는 관리자는 없고, 비용과 리소스를 찾기 쉽게 하려는 팀 규칙이다. 공용 계정 때는 `Service=techcourse`, `Role=techcourse-etc`, `ProjectTeam=yeogidam` 세 태그가 없는 리소스를 관리자가 지웠다. 아래 절차에 나오는 "세 태그"는 그때의 기록이다.
- **로그 그룹은 콘솔에서 먼저 만든다.** Docker `awslogs` 드라이버는 `awslogs-create-group`을 켜면, 에이전트는 없는 그룹을 만나면 그룹을 스스로 만드는데, 그렇게 생긴 그룹은 태그가 없고 보존 기간이 "만료 없음"이라 로그가 지워지지 않고 요금이 쌓인다. 공용 계정 때는 태그 없는 그룹을 관리자가 지워 로그가 끊기는 문제이기도 했다. 그래서 `deploy.sh`에 `awslogs-create-group`을 넣지 않았고(그룹이 없으면 `docker run`이 실패해 전환 전에 멈추고 기존 컨테이너가 계속 요청을 받는다), 에이전트 템플릿의 그룹 이름은 콘솔에 만든 이름과 한 글자도 달라서는 안 된다. 같은 이유로 템플릿에 `retention_in_days`를 넣지 않는데, 넣으면 에이전트가 콘솔에서 정한 보존 기간을 덮어쓴다.
- **이름을 먼저 정한다.** 알람, 대시보드, `deploy.sh`와 에이전트 템플릿이 아래 이름을 그대로 가리키므로 이름을 바꾸면 여러 곳을 함께 고쳐야 한다. 공용 계정 때는 삭제 권한이 없어 잘못 만든 리소스를 지우지도 못했다. 팀 계정에서도 아래 이름으로 만들었다.

| 종류 | 이름 | 비고 |
| --- | --- | --- |
| 로그 그룹 | `/yeogidam/dev/backend`, `/yeogidam/dev/nginx`, `/yeogidam/dev/mysql`, `/yeogidam/prod/backend`, `/yeogidam/prod/nginx` | 2026-10-01 콘솔에서 만듦, 보존 1개월 |
| 로그 그룹 | `/aws/rds/instance/yeogidam-prod-db/error`, `/aws/rds/instance/yeogidam-prod-db/slowquery` | 2026-10-02 RDS를 만들기 전에 콘솔에서 태그와 함께 만듦, 보존 1개월. RDS가 스스로 만들면 태그가 없다 |
| RDS 파라미터 그룹 | `yeogidam-prod-mysql84` | mysql8.4 패밀리. `slow_query_log=1`, `long_query_time=0.5`, `innodb_print_all_deadlocks=1`. 2026-10-02 |
| 지표 네임스페이스 | `Yeogidam/dev`, `Yeogidam/prod` | 에이전트와 지표 필터가 쓴다. 네임스페이스는 리소스가 아니라 따로 만들지 않는다 |
| 지표 필터가 만드는 지표 | `Nginx5xx`, `AppError` | 환경마다 하나씩 |
| 알람 | dev: `yeogidam-dev-nginx-5xx`, `yeogidam-dev-app-error`, `yeogidam-dev-disk-app`, `yeogidam-dev-disk-db`. prod: `yeogidam-prod-nginx-5xx`, `yeogidam-prod-app-error`, `yeogidam-prod-disk`, `yeogidam-prod-rds-storage` | 8개. 일곱 개는 2026-10-01, RDS 저장 공간은 2026-10-02 만듦. 디스크는 서버마다 하나씩이라 dev가 둘이다 |
| SNS 토픽 | `yeogidam-alerts` | 표준 토픽 하나를 두 환경이 같이 쓴다. 2026-10-01 만들고 팀 메일 1건 구독 |
| Lambda | `yeogidam-alerts-to-discord` | Python 3.13, 실행 역할 `yeogidam-lambda`(공용 계정 때는 `techcourse-lambda-execution-role`). 2026-10-01 등록, Discord 도착 확인 |
| 대시보드 | `yeogidam-observability` | 하나에 두 환경을 담는다. 2026-10-01 dev 위젯 6개로 만들고 같은 날 prod 줄을 더함. 2026-10-02 RDS 위젯 3개를 더해 9개 |

## 서버 절차

로컬에는 nginx도 에이전트도 없으므로 서버에서 돌린다. 스크립트는 렌더한 에이전트 설정이 지금 것과 같고 에이전트가 돌고 있으면 에이전트 적용을 건너뛰고, MySQL 설정도 같으면 컨테이너를 건드리지 않으므로 두 번 돌려도 안전하다.

### 앱 서버 (`yeogidam-dev`, `yeogidam-prod`)

저장소의 `Infra` 폴더를 서버로 올리고 `bootstrap-host.sh`를 돌린다. 스크립트가 nginx와 certbot 설치까지 맡으므로 처음 돌리는 서버(운영)에서는 인증서 발급도 같이 되고, 이미 돌린 서버(개발)에서는 certbot 설치와 인증서 발급을 건너뛰되 nginx 설정은 다시 렌더해 reload한 뒤 에이전트를 새로 깐다.

```bash
scp -r Infra ec2-user@<서버>:~/
ssh ec2-user@<서버>
sudo SERVER_NAME=<도메인> CERT_EMAIL=<메일> ENV_NAME=dev bash Infra/scripts/bootstrap-host.sh
```

`ENV_NAME`은 콘솔에 만든 그룹 이름과 맞아야 하므로 `dev`와 `prod`만 받고 다른 값이면 멈춘다. 스크립트는 `dnf`로 `amazon-cloudwatch-agent`를 깔고, 템플릿의 `${ENV_NAME}`만 `envsubst '${ENV_NAME}'`로 채워 `/opt/aws/amazon-cloudwatch-agent/etc/config.json`에 놓고, `amazon-cloudwatch-agent-ctl -a fetch-config -m ec2 -s`로 적용해 에이전트를 (재)시작하고, `systemctl enable`로 부팅 때 뜨게 한다. `envsubst`는 셸 변수 이름 꼴(`${ENV_NAME}`)만 치환하므로 에이전트 자체 문법인 `${aws:InstanceId}`는 변수 목록이 없어도 건드리지 않지만 앞으로 템플릿에 다른 `$이름`이 들어가도 `ENV_NAME`만 바뀌도록 목록을 준다.

PR #252를 머지하면 nginx 설정도 바뀐다(`log_format`에 `$request_id`가 붙고 `X-Request-Id` 헤더를 넘긴다). `bootstrap-host.sh`가 템플릿을 다시 렌더해 `nginx -t` 뒤 reload하므로 따로 할 일은 없다.

**앱 컨테이너의 로그 드라이버는 다음 배포 때 바뀐다.** `deploy.sh`는 `docker run` 옵션으로 드라이버를 정하므로 이미 떠 있는 컨테이너는 그대로이고 다음 배포가 컨테이너를 만들 때 `awslogs`가 된다. 드라이버 변경은 `deploy.sh`를 고치는 push와 함께 오므로 새 이미지가 빌드되어 어차피 교체된다. env 파일만 바뀌었을 때는 배포로 반영되지 않으므로 `Infra/scripts/restart-backend.sh`로 손배포한다(#267).

### 개발 DB 서버 (`yeogidam-dev-db`)

```bash
scp -r Infra ec2-user@<서버>:~/
ssh ec2-user@<서버>
sudo ENV_NAME=dev bash Infra/scripts/bootstrap-db-host.sh
```

`ENV_NAME`은 `dev`만 받는데, 운영 DB는 RDS로 가고 `/yeogidam/prod/mysql` 그룹을 만들지 않았으므로 `prod`를 받게 두면 실수로 돌렸을 때 에이전트가 태그도 보존 기간도 없는 그룹을 만들어 버리기 때문이다. 스크립트는 `Infra/mysql/observability.cnf`를 컨테이너의 `/etc/mysql/conf.d`로 바인드된 호스트 폴더 `/opt/yeogidam/mysql-conf/`에 복사하므로 mysqld가 시작할 때 설정을 읽는다. 파일이 이미 같으면 아무것도 하지 않고 다르면 복사한 뒤 `docker restart -t 60`으로 컨테이너를 다시 띄운다. 종료 대기 기본값인 10초가 지나면 SIGKILL이 가서 InnoDB가 더티 페이지를 다 쓰기 전에 죽을 수 있어 대기를 60초로 늘렸지만 실제 종료는 보통 몇 초 만에 끝난다. 이때 개발 DB가 mysqld 종료와 기동을 합쳐 보통 10초 안팎 멈추므로 팀이 쓰는 시간은 피한다. `docker restart`는 컨테이너 프로세스가 뜨자마자 돌아오고 mysql 이미지는 프로세스가 뜬 뒤에야 설정을 검사하므로, 스크립트는 최대 60초 동안 2초마다 `mysqladmin ping`으로 mysqld가 접속을 받는지 기다린다. mysqld가 제한 시간 안에 접속을 받지 못하거나 컨테이너가 재시작을 반복하면(`RestartCount` 증가) 스크립트는 멈추고 `error.log` 경로를 알려 준다. 이어서 `gettext`(envsubst용, DB 서버에는 `bootstrap-host.sh`를 돌린 적이 없어 깔려 있지 않다)와 에이전트를 깔고 `agent-db.json.template`을 앱 서버와 같은 방식으로 적용한다.

컨테이너 이름이나 설정 폴더가 기본값과 다르면 `MYSQL_CONTAINER_NAME`, `MYSQL_CONF_DIR`로 바꿀 수 있다. 다만 에이전트가 읽는 로그 경로는 템플릿에 볼륨 이름 `yeogidam-mysql-data`로 박혀 있으니 볼륨 이름이 다르면 템플릿도 고친다.

### 확인

서버에서 본다.

```bash
# 에이전트가 running인지
sudo /opt/aws/amazon-cloudwatch-agent/bin/amazon-cloudwatch-agent-ctl -a status
# 권한이나 그룹 이름 문제는 여기에 남는다
sudo tail -n 50 /opt/aws/amazon-cloudwatch-agent/logs/amazon-cloudwatch-agent.log
# 앱 서버: 컨테이너가 awslogs로 떠 있는지 (배포 뒤)
docker inspect --format '{{.HostConfig.LogConfig.Type}} {{json .HostConfig.LogConfig.Config}}' yeogidam-backend
# DB 서버: 로그 파일이 생겼는지
sudo ls -l /var/lib/docker/volumes/yeogidam-mysql-data/_data/slow.log /var/lib/docker/volumes/yeogidam-mysql-data/_data/error.log
```

콘솔에서 본다. CloudWatch > 로그 그룹에서 각 그룹에 스트림(`backend-blue` 또는 `backend-green`, `access`, `error`, `slow`)이 생기고 새 줄이 들어오면 된 것이다. 지표는 CloudWatch > 지표 > `Yeogidam/dev`, `Yeogidam/prod`에서 「InstanceId」 묶음에 `mem_used_percent`가, 「InstanceId, fstype, path」 묶음에 `disk_used_percent`가 보이면 된다. 에이전트가 60초 간격으로 보내므로 첫 값까지 1~2분 걸린다. 디스크 지표를 「InstanceId」 묶음에서 찾으면 안 보인다. 배포 잡의 `GITHUB_STEP_SUMMARY`에도 「로그: CloudWatch `/yeogidam/<env>/backend` 스트림 `backend-blue`, `backend-green`」으로 시작하는 줄이 찍힌다.

## 콘솔 절차

`ap-northeast-2` 리전에서 아래 순서대로 만들고 마지막에 태그를 한 번에 단다. 팀 계정에서는 `ProjectTeam=yeogidam` 하나만 단다.

### 1. 지표 필터

로그 그룹 > 지표 필터 탭 > 지표 필터 생성. 환경마다 두 개씩 모두 네 개를 만든다. dev 두 개는 2026-10-01에 만들었다(필터 이름 `nginx-5xx`, `app-error`).

| 로그 그룹 | 필터 패턴 | 네임스페이스 | 지표 이름 | 지표 값 | 기본값 |
| --- | --- | --- | --- | --- | --- |
| `/yeogidam/dev/nginx` | `[ip, timestamp, request, status_code = 5*, bytes, request_time, user_agent, request_id]` | `Yeogidam/dev` | `Nginx5xx` | 1 | 0 |
| `/yeogidam/dev/backend` | `{ $.level = "ERROR" }` | `Yeogidam/dev` | `AppError` | 1 | 0 |
| `/yeogidam/prod/nginx` | 위와 같음 | `Yeogidam/prod` | `Nginx5xx` | 1 | 0 |
| `/yeogidam/prod/backend` | 위와 같음 | `Yeogidam/prod` | `AppError` | 1 | 0 |

nginx 패턴은 `nginx.conf.template`의 `log_format main`을 공백으로 나눠 만들었다. `[$time_local]`과 `"$request"`, `"$http_user_agent"`는 대괄호와 따옴표 안이 통째로 한 필드로 잡혀 정확히 여덟 필드가 된다. 필드 수가 맞아야 매칭되므로 `log_format`을 고치면 nginx 패턴도 같이 고친다. 같은 그룹의 `error` 스트림 줄은 모양이 달라 여덟 필드에 안 맞으니 5xx로 세지지 않는다. 로그가 들어왔는데 매칭이 없을 때도 0을 찍어 그래프가 끊기지 않도록 기본값 0을 둔다. nginx 요청 제한(IP당 초당 10회, 로그인 경로 분당 10회)에 걸린 429는 남기면 거절된 요청 한 줄이 그대로 수집 요금이 되므로 access 로그에 아예 남기지 않는다. 그래서 지표 필터에도 대시보드에도 보이지 않고, 폭주가 있었는지는 EC2 기본 지표 `NetworkIn`과 `CPUUtilization`이 치솟는 것으로 본다.

앱 패턴은 logstash JSON의 최상위 키 `level`을 본다. 필터 생성 화면의 「패턴 테스트」에 실제 로그 줄을 넣어 매칭 여부를 보고 저장한다.

### 2. 알람

CloudWatch > 알람 > 알람 생성. 로그 지표 둘은 환경마다 하나씩이고 디스크는 서버마다 하나씩이라 dev에 네 개, prod에 세 개를 두고 RDS 저장 공간 하나를 더해 모두 여덟 개를 만든다. 일곱 개는 2026-10-01에, RDS 알람은 2026-10-02에 만들었다.

| 알람 | 지표 | 통계 | 기간 | 조건 |
| --- | --- | --- | --- | --- |
| `yeogidam-<env>-nginx-5xx` | `Yeogidam/<env>` `Nginx5xx` | Sum | 5분 | 5 이상 |
| `yeogidam-<env>-app-error` | `Yeogidam/<env>` `AppError` | Sum | 5분 | dev 5 이상, prod 1 이상 |
| `yeogidam-dev-disk-app` | `Yeogidam/dev` `disk_used_percent`, InstanceId = 앱 서버 | Maximum | 5분 | 85 이상 |
| `yeogidam-dev-disk-db` | `Yeogidam/dev` `disk_used_percent`, InstanceId = DB 서버 | Maximum | 5분 | 85 이상 |
| `yeogidam-prod-disk` | `Yeogidam/prod` `disk_used_percent`, InstanceId = 운영 앱 서버 | Maximum | 5분 | 85 이상 |
| `yeogidam-prod-rds-storage` | `AWS/RDS` `FreeStorageSpace`, DBInstanceIdentifier = `yeogidam-prod-db` | Minimum | 5분 | 2GiB(2147483648 바이트) 미만 |

통계는 지표의 성질에 따라 고른다. `Nginx5xx`와 `AppError`는 줄마다 1을 찍는 건수 지표라 Sum이어야 5분 안의 건수가 되고(Average면 언제나 1이라 알람에 안 걸린다), `disk_used_percent`는 비율이라 Maximum으로 5분 안의 최고치를 본다. `FreeStorageSpace`는 남은 양이라 Minimum으로 5분 안의 최저치를 보고 단위가 바이트라 임계값도 바이트로 적는다. RDS는 저장 공간 자동 확장을 꺼 두어 차면 쓰기가 멈추므로 저장 공간 알람이 유일한 안전망이다.

공통으로 다음과 같이 둔다.

- 평가할 데이터 포인트는 1 중 1이라 5분 안에 한 번 넘으면 바로 울린다.
- 누락된 데이터는 「양호」로 처리한다. 개발 서버는 요청이 없는 시간이 길어 로그 지표가 비는데, 이때 불충분 데이터로 넘어가면 Discord에 상태 변화 알림이 쓸데없이 온다.
- 알림은 ALARM과 OK 두 상태 모두 SNS 토픽 `yeogidam-alerts`로 보낸다. OK도 보내야 Discord에서 초록색으로 회복을 볼 수 있다.
- 알람 설명에 대응 방법 한 줄을 적는다. Lambda가 `AlarmDescription`을 Discord 메시지의 「설명」 필드로 같이 보여 주므로, 예를 들어 `yeogidam-prod-disk`에는 「`docker system df`와 `journalctl --disk-usage`로 큰 것을 찾는다」처럼 적으면 알림을 받은 사람이 바로 시작할 수 있다.

`dev` 네임스페이스에는 앱 서버와 DB 서버 두 `InstanceId`가 있어 지표 하나를 고르면 한 대만 보므로 디스크 알람을 서버마다 따로 두었다. 알람 이름에 서버가 들어가므로 울렸을 때 어디인지 바로 안다. 서버가 더 늘면 알람을 하나씩 더하는 대신 「Metrics Insights 쿼리」로 `SELECT MAX(disk_used_percent) FROM "Yeogidam/dev"`를 지표로 삼아 알람 하나로 덮는 방법도 있는데, 그때는 어느 서버인지를 대시보드 디스크 위젯에서 봐야 한다.

### 3. 대시보드

CloudWatch > 대시보드 > `yeogidam-observability` 하나를 만들고 아래 위젯을 둔다. 대시보드는 개당 월 3달러라 환경별로 나누지 않는다. 2026-10-01에 dev 기준으로 여섯 개를 만들고 같은 날 운영이 올라와 같은 위젯에 `Yeogidam/prod` 지표와 prod 알람과 prod 로그 그룹을 더했다. 2026-10-02에 RDS 위젯 세 개를 더해 아홉 개가 됐다.

| 위젯 | 종류 | 내용 |
| --- | --- | --- |
| 메모리 사용률 | 선 그래프 | `Yeogidam/dev`와 `Yeogidam/prod`의 `mem_used_percent`, `InstanceId`별로 세 줄(개발 앱, 개발 DB, 운영 앱) |
| 디스크 사용률 | 선 그래프 | 같은 방식으로 `disk_used_percent`. 85에 수평 주석선을 두면 알람선이 보인다 |
| nginx 5xx 건수 | 선 그래프 | 두 환경의 `Nginx5xx` Sum, 기간 5분 |
| 앱 ERROR 건수 | 선 그래프 | 두 환경의 `AppError` Sum, 기간 5분 |
| 알람 상태 | 알람 상태 위젯 | 알람 여덟 개 전부 |
| 최근 앱 ERROR | 로그 테이블 | `/yeogidam/dev/backend`와 `/yeogidam/prod/backend`, `fields @timestamp, @log, message, path, status, requestId \| filter level = "ERROR" \| sort @timestamp desc \| limit 20`. ERROR가 없으면 「No data found」가 정상이다 |
| RDS CPU와 연결 수 | 선 그래프 | `AWS/RDS` `CPUUtilization`(Average, 1분)과 `DatabaseConnections`(Maximum, 1분, 오른쪽 축). 단위가 달라 축을 나눈다 |
| RDS 남은 저장 공간과 메모리 | 선 그래프 | `FreeStorageSpace`와 `FreeableMemory`(Minimum, 5분). 둘 다 바이트라 한 축 |
| RDS 느린 쿼리 | 로그 테이블 | `/aws/rds/instance/yeogidam-prod-db/slowquery`, `fields @timestamp, @message \| sort @timestamp desc \| limit 20`. 0.5초를 넘긴 쿼리가 SQL 원문째 보인다. 부하 시험 때 병목 쿼리를 여기서 찾는다 |

저장은 오른쪽 위 「Save dashboard」를 눌러야 된다. 부하 시험 때는 시간 범위 1h에 자동 새로고침 1분으로 두고 본다.

### 4. SNS와 Lambda

1. SNS > 주제 > 주제 생성. 유형은 표준으로, 이름은 `yeogidam-alerts`로 만든다.
2. Lambda 함수 등록은 `Infra/lambda/alerts_to_discord.py` 머리 docstring의 여섯 단계를 따른다. 함수 이름은 `yeogidam-alerts-to-discord`, 런타임은 Python 3.13, 실행 역할은 `yeogidam-lambda`로 정한다. 코드는 파일 내용을 콘솔 편집기에 붙여 넣고, 환경 변수 `DISCORD_WEBHOOK_URL`에 Discord 채널의 웹훅 URL을 넣은 뒤 트리거로 SNS `yeogidam-alerts`를 건다. 핸들러 이름은 콘솔 기본값 `lambda_function.lambda_handler` 그대로 두면 되고 표준 라이브러리만 쓰므로 배포 패키지가 필요 없다.
3. 연결은 SNS 콘솔에서 `yeogidam-alerts`에 아무 문장이나 게시해 확인한다. 본문이 그대로 Discord에 오면 된 것이고 실제 알람은 색 있는 embed(ALARM 빨강, OK 초록)로 오며 시각은 KST로 바꿔 보여 준다.
4. 알람을 만들 때 알림 대상으로 앞에서 만든 토픽을 고른다. 알람 생성 화면에서는 이미 있는 토픽만 고를 수 있으므로 토픽을 알람보다 먼저 만든다.
5. 2026-10-01에 토픽과 메일 구독(팀 공용 주소 1건, 확인 완료)과 Lambda를 만들었고, 토픽에 시험 메시지를 게시해 메일과 Discord 양쪽에 도착하는 것을 확인했다. Discord 채널은 지금 하나를 두 환경이 같이 쓰고, 출시 뒤 개발 알람이 운영 알람을 묻으면 토픽 `yeogidam-alerts-prod`와 Lambda 하나를 더 만들어 다른 웹훅을 넣는다.

### 5. 태그를 한 번에 단다

팀 계정에서는 `ProjectTeam=yeogidam` 하나만 달면 된다. 아래의 "세 태그"와 개수는 공용 계정에서 한 기록이다.

Resource Groups & Tag Editor > Tag Editor에서 리전 `ap-northeast-2`, 리소스 유형에 `CloudWatch::Alarm`, `SNS::Topic`, `Lambda::Function`, `Logs::LogGroup`을 고르고 검색한 뒤, 이름이 `yeogidam`으로 시작하는 것을 모두 선택해 「선택한 리소스의 태그 관리」에서 세 태그를 한 번에 단다. 만들 때 하나씩 달아도 되지만 빠뜨린 것이 없는지 마지막에 여기서 한 번 훑는 편이 안전하다. 대시보드와 지표 필터는 태그 항목이 없다. 2026-10-01에 dev 리소스 11개(알람 4, 토픽 1, Lambda 1, 로그 그룹 5)에 달았고, `ProjectTeam = yeogidam`으로 다시 검색해 11개가 나오는 것을 확인했다. 같은 날 저녁 prod 알람 3개까지 14개가 됐다. 2026-10-02 RDS 쪽은 인스턴스와 파라미터 그룹과 로그 그룹 2개는 만들 때 달았고 알람 `yeogidam-prod-rds-storage`만 Tag Editor로 달았다. Lambda가 첫 실행 때 스스로 만드는 `/aws/lambda/yeogidam-alerts-to-discord` 로그 그룹은 태그 없이 생기므로 2026-10-02에 따로 달았다. 2026-12에 팀 계정으로 옮길 때는 리소스를 만들면서 `ProjectTeam=yeogidam` 하나를 달았다. 팀이 만든 리소스 전체 목록은 [current-state.md](current-state.md) 「AWS 리소스 목록」에 있다.

## 알아 둘 제약

- **`status`와 `durationMs`는 문자열이다.** MDC 값이 문자열이라 JSON에도 `"status":"500"`, `"durationMs":"14"`처럼 실린다. 지표 필터에서 두 키를 걸 때는 `{ $.status = "500" }`처럼 따옴표로 비교해야 맞고 숫자 비교(`{ $.durationMs > 1000 }`)는 매칭되지 않는다. 소요 시간을 기준으로 지표를 세고 싶어지면 문자열 패턴으로 억지로 맞추기보다 MDC 대신 숫자 필드로 남기게 앱을 고친다.
- **에이전트가 보내는 로그의 이벤트 시각은 줄을 읽은 시각이다.** 템플릿의 `collect_list`에 `timestamp_format`을 주지 않았으므로 nginx와 MySQL 로그의 `@timestamp`에는 로그 줄에 적힌 시각 대신 에이전트가 읽은 시각이 들어간다(`timezone` 키는 `timestamp_format`이 있을 때만 뜻이 있어 넣지 않았다). 실시간으로는 몇 초 차이라 상관없지만 에이전트가 멈췄다가 밀린 줄을 한꺼번에 올리면 전부 올린 시각으로 찍히므로 requestId로 시간순 대조할 때는 줄 안의 시각을 같이 본다. 앱 로그도 Docker가 줄을 받은 시각이 실리므로 두 쪽 기준이 같다.
- **개발 DB의 `docker logs`에 MySQL 에러가 더 이상 안 나온다.** `observability.cnf`가 `log_error`를 파일로 돌렸기 때문이다. 서버에서 볼 때는 `/var/lib/docker/volumes/yeogidam-mysql-data/_data/error.log`를, 콘솔에서는 `/yeogidam/dev/mysql`의 `error` 스트림을 본다. 설정이 틀려 mysqld가 못 뜰 때도 이유는 같은 파일에 남는다.
- **보존 기간은 콘솔에서 바꾼다.** 지금은 다섯 그룹 모두 1개월이고 출시 뒤 `prod` 두 그룹은 3개월로 늘린다. 템플릿에 `retention_in_days`가 없으므로 콘솔 값이 그대로 남는다.
- **운영 DB 로그는 RDS 로그 내보내기가 보낸다(2026-10-02).** `/yeogidam/prod/mysql` 그룹은 없고 `bootstrap-db-host.sh`는 개발 서버 전용이다. RDS `yeogidam-prod-db`는 파라미터 그룹 `yeogidam-prod-mysql84`(`slow_query_log=1`, `long_query_time=0.5`)로 개발 DB와 같은 기준이고 로그 내보내기는 error와 slowquery만 켰다. general은 들어온 쿼리를 전부 남겨 부하 시험 때 요금이 바로 늘고 audit는 옵션 그룹에 플러그인을 더 넣어야 하는데 감사 요건이 없다. 그룹은 `/aws/rds/instance/yeogidam-prod-db/error`와 `/slowquery`이고 RDS가 스스로 만들면 태그도 보존 기간도 없으므로 인스턴스보다 먼저 콘솔에서 태그와 함께 만들었다. 스트림 이름은 `yeogidam-prod-db`다. 느린 쿼리 경로는 앱 서버에서 `SELECT SLEEP(1)`을 보내 slowquery 그룹에 같은 문장이 들어오는 것으로 확인했다. Performance Insights는 micro 클래스에서 지원되지 않고 Enhanced Monitoring은 공용 계정에서 IAM 역할(`rds-monitoring-role`)을 만들 수 없어 켜지 못했고, 팀 계정에서는 비용 때문에 켜지 않았다. RDS 기본 지표(`AWS/RDS`)는 1분 간격으로 무료라 대시보드와 알람에 그대로 쓴다.
- **`awslogs` 드라이버는 기본 blocking 모드다.** CloudWatch API가 오래 멈추면 앱의 stdout 쓰기가 막힐 수 있다. 같은 리전이고 IAM 역할로 붙으므로 우선 그대로 두고 응답이 이유 없이 느려지는 일이 보이면 `--log-opt mode=non-blocking`을 검토한다.
- **`awslogs` 드라이버가 실패하면 배포가 전환 전에 멈춘다.** 그룹이 없거나 역할에 권한이 없으면 `docker run`이 새 컨테이너를 띄우지 못한다. 이때는 nginx를 전환하기 전이라 기존 컨테이너가 계속 요청을 받고 배포만 실패로 기록된다. 그룹 이름을 바꿀 때는 콘솔에 새 그룹을 먼저 만든다.

## 비용

| 항목 | 단가 | 현재 구성 |
| --- | --- | --- |
| 대시보드 | 개당 월 3달러 | 1개, 3달러 |
| 커스텀 지표 | 개당 월 0.3달러 | 에이전트 서버 3대 × 2개와 지표 필터 4개로 10개, 3달러. RDS 기본 지표(`AWS/RDS`)는 무료라 세지 않는다 |
| 알람 | 개당 월 0.1달러 | 8개, 0.8달러 |
| 로그 수집 | GB당 0.76달러 | 월 1GB 안팎, 0.76달러. RDS error와 slowquery는 양이 적다 |

합쳐서 월 7달러 안팎이다. 지표와 알람을 하나 더할 때마다 각각 0.3달러와 0.1달러가 붙으므로, 보고 싶은 것이 생기면 지표를 새로 보내기보다 있는 로그를 Logs Insights로 조회하는 쪽을 먼저 본다. 조회는 스캔한 데이터 GB당 과금이라 지금 로그 양에서는 무시할 만하다.

## 사고 기록

알람이 울려 대응한 일은 `Backend/docs/infra/incidents/<날짜>-<제목>.md`에 남긴다. 파일 이름은 `2026-10-15-prod-disk-full.md`처럼 날짜를 앞에 두어 정렬되게 한다. 아래 다섯 항목을 적되 항목마다 한 문단이면 된다.

1. **감지 시각.** 알람이 ALARM으로 바뀐 시각(Discord 메시지의 KST 시각)과 사람이 처음 본 시각.
2. **알림 경로.** 어느 알람이 울렸고 Discord로 왔는지, 아니면 사용자 문의나 다른 경로로 알았는지. 알람이 못 잡은 사고면 어느 조건을 더해야 잡을 수 있었는지 같이 적는다.
3. **원인.** 무엇이 왜 그렇게 됐는지. requestId, 로그 줄, 지표 그래프처럼 근거가 된 것을 붙인다.
4. **조치.** 무엇을 해서 복구했는지와 OK로 돌아온 시각.
5. **재발 방지.** 코드나 설정이나 알람 조건을 무엇으로 바꿨는지, 또는 바꾸지 않기로 한 이유. 바꾼 것이 PR이면 번호를 적는다.

사고가 없어도 알람 조건을 바꿨을 때는 위 알람 표를 고친다.

기록 목록.

- [2026-10-01 개발 환경 카카오 로그인 503](incidents/2026-10-01-dev-kakao-login-503.md). 알람 기준 미만이라 울리지 않았고 대시보드 로그 테이블에서 KOE303(redirect_uri 불일치)으로 원인을 읽은 첫 사례. 같은 날 두 환경에서 일부러 울린 드릴 결과도 끝에 있다.
