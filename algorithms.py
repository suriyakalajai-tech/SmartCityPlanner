"""Graph and spatial algorithms used by Smart City Planner."""
from collections import deque
import heapq


def dijkstra(graph, source, target):
    if source not in graph or target not in graph:
        return None
    distances = {node: float('inf') for node in graph}
    previous = {}
    distances[source] = 0.0
    queue = [(0.0, source)]
    while queue:
        distance, node = heapq.heappop(queue)
        if distance != distances[node]:
            continue
        if node == target:
            break
        for neighbour, weight in graph[node]:
            candidate = distance + float(weight)
            if candidate < distances.get(neighbour, float('inf')):
                distances[neighbour] = candidate
                previous[neighbour] = node
                heapq.heappush(queue, (candidate, neighbour))
    if distances.get(target, float('inf')) == float('inf'):
        return None
    path, node = [], target
    while node != source:
        path.append(node)
        node = previous[node]
    path.append(source)
    return {'distance': round(distances[target], 3), 'path': list(reversed(path))}


def alternative_path(graph, source, target):
    best = dijkstra(graph, source, target)
    if not best:
        return None
    candidates = []
    for a, b in zip(best['path'], best['path'][1:]):
        altered = {node: list(edges) for node, edges in graph.items()}
        altered[a] = [(v, w) for v, w in altered[a] if v != b]
        altered[b] = [(v, w) for v, w in altered[b] if v != a]
        candidate = dijkstra(altered, source, target)
        if candidate:
            candidates.append(candidate)
    return min(candidates, key=lambda item: item['distance']) if candidates else None


def kruskal(nodes, edges):
    parent = {node: node for node in nodes}
    rank = {node: 0 for node in nodes}

    def find(node):
        while parent[node] != node:
            parent[node] = parent[parent[node]]
            node = parent[node]
        return node

    selected, total = [], 0.0
    for edge in sorted(edges, key=lambda item: float(item['cost'])):
        a, b = edge['source'], edge['target']
        if a not in parent or b not in parent:
            continue
        ra, rb = find(a), find(b)
        if ra != rb:
            if rank[ra] < rank[rb]:
                ra, rb = rb, ra
            parent[rb] = ra
            if rank[ra] == rank[rb]:
                rank[ra] += 1
            selected.append(edge)
            total += float(edge['cost'])
    return selected, round(total, 3)


def connected_components(graph):
    seen, groups = set(), []
    for start in graph:
        if start in seen:
            continue
        stack, group = [start], []
        seen.add(start)
        while stack:
            node = stack.pop()
            group.append(node)
            for nxt, _ in graph.get(node, []):
                if nxt not in seen:
                    seen.add(nxt)
                    stack.append(nxt)
        groups.append(group)
    return groups


def edmonds_karp(capacity, source, sink):
    residual = {u: dict(edges) for u, edges in capacity.items()}
    for u, edges in list(residual.items()):
        for v in edges:
            residual.setdefault(v, {}).setdefault(u, 0.0)
    total = 0.0
    while True:
        parent = {source: None}
        queue = deque([source])
        while queue and sink not in parent:
            u = queue.popleft()
            for v, cap in residual.get(u, {}).items():
                if cap > 0 and v not in parent:
                    parent[v] = u
                    queue.append(v)
        if sink not in parent:
            break
        amount, node = float('inf'), sink
        while parent[node] is not None:
            prev = parent[node]
            amount = min(amount, residual[prev][node])
            node = prev
        node = sink
        while parent[node] is not None:
            prev = parent[node]
            residual[prev][node] -= amount
            residual[node][prev] = residual[node].get(prev, 0.0) + amount
            node = prev
        total += amount
    return round(total, 3), residual
