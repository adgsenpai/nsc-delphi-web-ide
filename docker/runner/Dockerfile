# NSC Delphi Web IDE - sandboxed Pascal runner (paper sections 11-12)
# A minimal Linux image with the Free Pascal Compiler and a non-root user.
# Each learner submission is compiled and executed inside a disposable
# container with CPU, memory, output and network restrictions.
FROM debian:bookworm-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends fpc ca-certificates \
 && rm -rf /var/lib/apt/lists/*

COPY run-pascal.sh /usr/local/bin/run-pascal.sh
RUN chmod +x /usr/local/bin/run-pascal.sh \
 && useradd -m -u 1000 runner

USER runner
WORKDIR /home/runner/work

# The learner's main.pas (and optional input.txt) are mounted at /home/runner/work.
ENTRYPOINT ["/usr/local/bin/run-pascal.sh"]
