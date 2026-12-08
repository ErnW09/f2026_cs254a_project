// Prints MemFlags raw values to confirm the bit layout with and without DXA.
#include "types.h"
#include <cstdio>
using namespace vortex;
int main() {
  MemFlags f; f.fetch = 1; printf("fetch raw=0x%x\n", f.raw);
  MemFlags h; h.noalloc = 1; printf("noalloc raw=0x%x\n", h.raw);
#ifdef VX_CFG_EXT_DXA_ENABLE
  MemFlags g; g.dxa_notify_done = 1; printf("dxa_notify_done raw=0x%x\n", g.raw);
  MemFlags b; b.dxa_notify_bar_id = 0xffff; printf("dxa_notify_bar_id=0xffff raw=0x%x\n", b.raw);
#endif
  return 0;
}
