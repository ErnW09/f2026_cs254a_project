# CS254A project environment: the Vortex toolchain is baked into the image and
# the project folder (including the vortex/ source) is mounted from the host.
# Build and run it through ./container.sh, which names the container
# cs254a_project (a Dockerfile cannot set a container name).
FROM ubuntu:22.04

ARG DEBIAN_FRONTEND=noninteractive
ARG USERNAME=dev
ARG USER_UID=1000
ARG USER_GID=1000

# The prebuilt toolchain ships as .tar.bz2 parts; Python covers the sweep and
# plotting scripts.
RUN apt-get update && apt-get install -y --no-install-recommends \
        build-essential git wget curl ca-certificates bzip2 xz-utils \
        software-properties-common sudo less vim \
        python3 python3-pip python3-numpy python3-pandas python3-matplotlib python3-yaml \
    && rm -rf /var/lib/apt/lists/*

# Vortex's baseline apt dependencies (SimX, rtlsim, regression tests).
COPY vortex/ci/install_dependencies.sh /tmp/vortex-setup/
RUN sh /tmp/vortex-setup/install_dependencies.sh && rm -rf /var/lib/apt/lists/*

# Prebuilt toolchain at the TOOLCHAIN_REV pinned in vortex/VERSION, so it always
# matches the mounted source. Ubuntu 22.04 uses the focal builds, the same
# mapping vortex/configure applies.
ENV TOOLDIR=/opt/vortex-tools
COPY vortex/VERSION vortex/ci/toolchain_install.sh.in /tmp/vortex-setup/
RUN cd /tmp/vortex-setup \
    && . ./VERSION \
    && TOOLCHAIN_REV=$TOOLCHAIN_REV TOOLDIR=$TOOLDIR OSVERSION=ubuntu/focal \
       bash ./toolchain_install.sh.in \
    && rm -rf /tmp/vortex-setup

ENV PATH=$TOOLDIR/verilator/bin:$TOOLDIR/llvm-vortex/bin:$TOOLDIR/pocl/bin:$TOOLDIR/chipstar/bin:$TOOLDIR/mesa-vortex/bin:$PATH
ENV LD_LIBRARY_PATH=$TOOLDIR/llvm-vortex/lib:$TOOLDIR/mesa-vortex/lib

# Match the host user's UID/GID so files written to the mounted folder
# (vortex/build, results) stay owned by the host user.
RUN (getent group "$USER_GID" >/dev/null || groupadd -g "$USER_GID" "$USERNAME") \
    && useradd -m -u "$USER_UID" -g "$USER_GID" -s /bin/bash "$USERNAME" \
    && echo "$USERNAME ALL=(ALL) NOPASSWD:ALL" > "/etc/sudoers.d/$USERNAME"

USER $USERNAME
WORKDIR /work
CMD ["bash"]
