from algorithms import dijkstra, alternative_path, kruskal, connected_components, edmonds_karp


def test_dijkstra_and_alternative():
    graph={'A':[('B',2),('C',5)],'B':[('A',2),('C',1),('D',5)],'C':[('A',5),('B',1),('D',1)],'D':[('B',5),('C',1)]}
    assert dijkstra(graph,'A','D')['path']==['A','B','C','D']
    assert alternative_path(graph,'A','D') is not None


def test_kruskal():
    edges=[{'source':'A','target':'B','cost':2},{'source':'B','target':'C','cost':1},{'source':'A','target':'C','cost':5}]
    chosen,total=kruskal(['A','B','C'],edges)
    assert len(chosen)==2 and total==3


def test_components():
    graph={'A':[('B',1)],'B':[('A',1)],'C':[]}
    assert len(connected_components(graph))==2


def test_max_flow():
    capacity={'s':{'a':3,'b':2},'a':{'t':2},'b':{'t':3},'t':{}}
    flow,_=edmonds_karp(capacity,'s','t')
    assert flow==4
