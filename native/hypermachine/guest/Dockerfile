FROM alpine:3.22
RUN apk add --no-cache linux-virt kmod tini busybox-initscripts iproute2 python3 nodejs npm bash coreutils findutils mount util-linux util-linux-misc font-dejavu py3-pillow py3-openpyxl py3-lxml py3-xlsxwriter py3-pip cpio gzip \
    && python3 -m pip install --break-system-packages --no-cache-dir python-docx==1.2.0 python-pptx==1.0.2 \
    && python3 -c 'import docx, pptx, openpyxl, PIL' \
    && test -x /usr/share/udhcpc/default.script && command -v udhcpc && command -v ip
COPY verify-tools.sh /tmp/verify-tools.sh
RUN sh /tmp/verify-tools.sh && rm /tmp/verify-tools.sh
COPY agent.py /sbin/flexcrew-agent.py
COPY execute.py /sbin/flexcrew-exec.py
COPY network_policy.py /sbin/network_policy.py
COPY init /init
COPY wsl.py /sbin/flexcrew-wsl.py
COPY wsl.conf /etc/wsl.conf
RUN chmod 755 /init /sbin/flexcrew-agent.py /sbin/flexcrew-exec.py \
    && mkdir -p /tmp /proc /sys /dev /run /mnt/flexcrew \
    && ln -sf /init /sbin/mount.drvfs \
    && rm -rf /var/cache/apk/*
