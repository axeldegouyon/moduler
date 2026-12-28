# syntax=docker/dockerfile:1
FROM restic/restic:0.20.0@sha256:93999df80d4ac6cb148e82d2ef1fe6a81996f17ff535e772723538211b31555a AS restic

# The same version of Postgres as the store's, for its tools and to test the backups.
FROM postgres:17.12-alpine@sha256:84962f84a57fd2e6333de040999ad81cb6497e10bbf428579955fec06c5db325
COPY --from=restic /usr/bin/restic /usr/local/bin/restic
COPY infra/backup/backup.sh /usr/local/bin/backup
# Security updates since the base image, without gosu, which only changes the user. bsdtar writes and
# reads .zip files of any size without keeping them in memory.
RUN apk upgrade --no-cache && apk add --no-cache libarchive-tools && rm /usr/local/bin/gosu \
    && chmod 755 /usr/local/bin/backup && mkdir -p /state && chown postgres:postgres /state
USER 70
HEALTHCHECK --interval=10m --timeout=5s --start-period=26h --retries=1 \
  CMD ["sh", "-c", "find /state/last-success -mmin -1560 | grep -q ."]
ENTRYPOINT ["backup"]
CMD ["schedule"]
