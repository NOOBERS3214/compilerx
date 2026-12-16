FROM node:24-bookworm-slim AS node
RUN npm install --prefix /opt/ts --no-audit --no-fund typescript@5.9.3 @types/node@22.19.19

FROM mcr.microsoft.com/dotnet/sdk:10.0-noble
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
      python3 g++ fp-compiler golang-go openjdk-21-jdk-headless php-cli ruby rustc libatomic1 \
    && rm -rf /var/lib/apt/lists/*
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=node /opt/ts /opt/ts
COPY run.py /opt/run.py

ENV HOME=/tmp LANG=C.UTF-8 GOMAXPROCS=1 GOTOOLCHAIN=local \
    DOTNET_CLI_TELEMETRY_OPTOUT=1 DOTNET_NOLOGO=1 DOTNET_PROCESSOR_COUNT=1 \
    DOTNET_CLI_HOME=/tmp DOTNET_EnableDiagnostics=0
USER 65534:65534
WORKDIR /tmp
# The outer deadline also applies if the web process disconnects.
ENTRYPOINT ["/usr/bin/timeout", "-s", "KILL", "25", "python3", "-I", "/opt/run.py"]
