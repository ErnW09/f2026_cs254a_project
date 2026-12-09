LINK = "-DVX_CFG_SLOW_CHIPLET=1 -DVX_CFG_SLOW_CHIPLET_LINK_LATENCY=42 -DVX_CFG_DATA_LINK_LATENCY=21 -DVX_CFG_DATA_LINK_BW=64"
FS = {
    "A": "-DVX_CFG_CHIPLET_DISPATCH=3 -DVX_CFG_KERNEL_BOUNDARY=1 -DVX_CFG_KMU_LINK_LATENCY=16 " + LINK,
    "B": "-DVX_CFG_CHIPLET_DISPATCH=1 -DVX_CFG_KERNEL_BOUNDARY=1 -DVX_CFG_LOCAL_BARRIER=1 -DVX_CFG_KMU_LINK_LATENCY=16 " + LINK,
    "C": "-DVX_CFG_CHIPLET_DISPATCH=2 -DVX_CFG_KERNEL_BOUNDARY=1 -DVX_CFG_LOCAL_BARRIER=2 "
         "-DVX_CFG_CHIPLET_MEMORY=1 -DVX_CFG_MEM_PLACEMENT=1 " + LINK,
}
out = ["# label|app|clusters|cores|args|configs"]
for c, k in ((2, 2), (4, 2)):
    for fs, cf in FS.items():
        for app in ("vecadd", "sgemm", "fence", "multikernel", "async_gbarrier", "cta_cluster"):
            a, x = ("-g9", " -DVX_CFG_EXT_DXA_ENABLE") if app == "cta_cluster" else ("", "")
            out.append(f"a_{c}x{k}_{fs}_{app}|{app}|{c}|{k}|{a}|{cf}{x}")
open("/home/ernwang/coursework/cs254a/project/logs/agents/agent-base/list_apps.txt", "w").write("\n".join(out) + "\n")
print(len(out) - 1)
