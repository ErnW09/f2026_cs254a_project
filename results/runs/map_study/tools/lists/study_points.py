"""The step-1 study's points: slow-chiplet points from d2_slow, and first
touch alone. New link meaning: every link adds 21 cycles per crossing and
carries 64 B/cycle per chiplet; chiplet 3's own link as named."""

LINK = "-DVX_CFG_DATA_LINK_LATENCY=21 -DVX_CFG_DATA_LINK_BW=64"
FT = "-DVX_CFG_CHIPLET_MEMORY=1 -DVX_CFG_MEM_PLACEMENT=1"


def slow(lat, bw):
    return f"-DVX_CFG_SLOW_CHIPLET=3 -DVX_CFG_SLOW_CHIPLET_LINK_LATENCY={lat} -DVX_CFG_SLOW_CHIPLET_LINK_BW={bw}"


# name, clusters, cores, flags, mode-1 busy cycles per chiplet over the chain
# (--perf=1, mean per core; d2_slow/notes/perf1_busy.txt and
# d2_first_touch/perf1_*), CTAs per core over the chain under the even split
POINTS = [
    ("c4x4_hub_s42", 4, 4, f"{slow(42, 64)} {LINK}", [170236, 170033, 170149, 187551], 48),
    ("c4x4_hub_s84", 4, 4, f"{slow(84, 64)} {LINK}", [170173, 170006, 170133, 226459], 48),
    ("c4x8_hub_s42", 4, 8, f"{slow(42, 64)} {LINK}", [87609, 87679, 87630, 97965], 24),
    ("c4x8_hub_s84", 4, 8, f"{slow(84, 64)} {LINK}", [87748, 87882, 87780, 119798], 24),
    ("c4x4_hub_sbw4", 4, 4, f"{slow(21, 4)} {LINK}", [170226, 170174, 170142, 184720], 48),
    ("c4x4_pcft_s42", 4, 4, f"{FT} {slow(42, 64)} {LINK}", [156638, 181777, 181738, 214115], 48),
    ("c4x4_pcft", 4, 4, f"{FT} {LINK}", [156636, 181774, 181751, 181814], 48),
    ("c4x8_pcft", 4, 8, f"{FT} {LINK}", [80115, 92559, 92608, 92590], 24),
]
