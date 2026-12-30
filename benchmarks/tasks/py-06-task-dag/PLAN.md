# Plan
- [ ] Implement `topo_sort(nodes, edges)` where each edge `(dep, target)` means `dep` must run before `target`
- [ ] Break ties lexicographically (deterministic order using a min-heap)
- [ ] Include isolated nodes that have no edges
- [ ] Detect cycles and raise `ValueError`
