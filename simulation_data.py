"""Deterministic, offline Chennai demonstration geography and network inventory.
Coordinates are approximate planning anchors, not surveyed municipal assets.
"""
import math

_LOCALITIES = [
("Thiruvanmiyur",12.9825,80.2590),("Adyar",13.0012,80.2565),("Besant Nagar",13.0003,80.2660),
("Mylapore",13.0368,80.2676),("Triplicane",13.0588,80.2750),("Royapettah",13.0520,80.2630),
("T Nagar",13.0418,80.2341),("Nungambakkam",13.0569,80.2425),("Kodambakkam",13.0525,80.2250),
("Guindy",13.0067,80.2206),("Velachery",12.9750,80.2210),("Perungudi",12.9600,80.2430),
("Thoraipakkam",12.9415,80.2360),("Sholinganallur",12.9010,80.2270),("Pallikaranai",12.9380,80.2150),
("Medavakkam",12.9170,80.1920),("Tambaram",12.9249,80.1000),("Chromepet",12.9516,80.1400),
("Pallavaram",12.9675,80.1491),("St Thomas Mount",13.0030,80.1960),("Alandur",13.0027,80.2010),
("Saidapet",13.0210,80.2230),("West Mambalam",13.0380,80.2240),("Ashok Nagar",13.0350,80.2110),
("Anna Nagar",13.0850,80.2101),("Kilpauk",13.0827,80.2380),("Egmore",13.0732,80.2609),
("Chetpet",13.0710,80.2410),("Aminjikarai",13.0690,80.2250),("Arumbakkam",13.0730,80.2150),
("Koyambedu",13.0694,80.1948),("Mogappair",13.0830,80.1760),("Ambattur",13.1143,80.1548),
("Avadi",13.1147,80.1010),("Purasawalkam",13.0870,80.2580),("Perambur",13.1160,80.2330),
("Kolathur",13.1240,80.2120),("Madhavaram",13.1480,80.2310),("Tondiarpet",13.1270,80.2900),
("Washermanpet",13.1130,80.2870),("Royapuram",13.1080,80.2950),("George Town",13.0920,80.2890),
("Thiruvottiyur",13.1600,80.3010),("Manali",13.1660,80.2670),("Porur",13.0350,80.1580),
("Valasaravakkam",13.0400,80.1730),("Ramapuram",13.0250,80.1850),("Madipakkam",12.9620,80.1980),
("Nanganallur",12.9810,80.1900),("Keelkattalai",12.9540,80.1850),("Urapakkam",12.8680,80.0800)
]
# Additional CMA-wide anchors (approximate locality centroids; not ward boundaries).
# Coverage extends beyond the older 50-locality Chennai-core demonstration.
_LOCALITIES += [
("Gummidipoondi",13.4070,80.1080),("Ponneri",13.3220,80.1940),("Minjur",13.2790,80.2580),
("Puzhal",13.1570,80.2040),("Red Hills",13.1880,80.1870),("Thiruninravur",13.1210,80.0340),
("Tiruvallur",13.1430,79.9080),("Tiruttani",13.1760,79.6160),("Arakkonam",13.0840,79.6700),
("Sriperumbudur",12.9670,79.9450),("Kanchipuram",12.8340,79.7030),
("Kundrathur",12.9970,80.0970),("Poonamallee",13.0480,80.0950),("Thiruverkadu",13.0720,80.1260),
("Mangadu",13.0390,80.0610),("Maraimalai Nagar",12.7930,80.0250),("Guduvancheri",12.8450,80.0610),
("Chengalpattu",12.6920,79.9770),("Uthiramerur",12.6140,79.7580),("Perungalathur",12.9040,80.0860),
("Vandalur",12.8920,80.0810),("Kelambakkam",12.7870,80.2200),("Thiruporur",12.7260,80.1890),
("Mamallapuram",12.6260,80.1920),("Kalpakkam",12.5230,80.1600),("ECR Kovalam",12.7900,80.2450),
("Oragadam",12.8450,79.9990),("Wallajabad",12.7900,79.8240),("Thirumazhisai",13.0520,80.0580)
]
NODES = [{"id":n,"lat":lat,"lon":lon,"core":True} for n,lat,lon in _LOCALITIES]

def _km(a,b):
    y1,y2=math.radians(a["lat"]),math.radians(b["lat"])
    dx=(b["lon"]-a["lon"])*111*math.cos((y1+y2)/2)
    dy=(b["lat"]-a["lat"])*111
    return math.hypot(dx,dy)

# Add two reproducible planning cells around every named locality. These are synthetic study zones, not official wards.
_base_nodes=list(NODES)
for i,base in enumerate(_base_nodes):
    for sector in (1,2):
        lat_offset=((i*7+sector*3)%9-4)*0.0011
        lon_offset=((i*5+sector*4)%11-5)*0.0012
        NODES.append({"id":f"{base['id']} Sector {sector}","lat":base["lat"]+lat_offset,"lon":base["lon"]+lon_offset,"core":False})

# Three nearest neighbours per locality, deduplicated into a connected candidate graph.
_pairs={}
for i,a in enumerate(NODES):
    nearest=sorted((( _km(a,b),j,b) for j,b in enumerate(NODES) if i!=j),key=lambda x:x[0])[:3]
    for dist,j,b in nearest:
        x,y=sorted((i,j))
        _pairs[(x,y)]=(NODES[x]["id"],NODES[y]["id"],round(max(.7,dist*1.22),2))
# Guarantee a connected metropolitan backbone: add a minimum spanning tree
# between all named locality anchors, then connect each generated planning cell
# directly to its parent locality. The remaining nearest-neighbour links provide
# alternate candidate corridors for routing, optimization and failure simulation.
_parent=list(range(len(_base_nodes)))
def _find(i):
    while _parent[i] != i:
        _parent[i] = _parent[_parent[i]]
        i = _parent[i]
    return i
_core_candidates=sorted((_km(a,b),i,j) for i,a in enumerate(_base_nodes)
                        for j,b in enumerate(_base_nodes[i+1:],i+1))
for distance,i,j in _core_candidates:
    ri,rj=_find(i),_find(j)
    if ri != rj:
        _parent[ri]=rj
        x,y=sorted((i,j))
        _pairs[(x,y)]=(_base_nodes[x]["id"],_base_nodes[y]["id"],round(max(.7,distance*1.22),2))
# Explicit parent spokes guarantee that no synthetic planning cell is isolated.
for i,base in enumerate(_base_nodes):
    for sector in (1,2):
        child_id=f"{base['id']} Sector {sector}"
        child_index=next(j for j,node in enumerate(NODES) if node["id"]==child_id)
        x,y=sorted((i,child_index))
        _pairs[(x,y)]=(NODES[x]["id"],NODES[y]["id"],round(max(.7,_km(NODES[x],NODES[y])*1.22),2))
ROAD_PAIRS=list(_pairs.values())

_facility_localities = [
    "Thiruvanmiyur","Adyar","Guindy","T Nagar","Anna Nagar","Koyambedu","Ambattur",
    "Avadi","Madhavaram","Tondiarpet","Thiruvottiyur","Ponneri","Gummidipoondi",
    "Tiruvallur","Tiruttani","Arakkonam","Sriperumbudur","Poonamallee","Kanchipuram",
    "Kundrathur","Tambaram","Pallavaram","Guduvancheri","Maraimalai Nagar",
    "Chengalpattu","Kelambakkam","Mamallapuram","Medavakkam","Sholinganallur",
    "Urapakkam","Oragadam"
]
FACILITIES=[]
_categories=("Hospital","Fire Station","School","Transit Hub","Emergency Centre","Public Health Centre")
for i,name in enumerate(_facility_localities):
    n=next(node for node in NODES if node["id"]==name)
    category=_categories[i%len(_categories)]
    FACILITIES.append({"id":f"F{i+1}","name":f"{n['id']} {category}","category":category,
      "locality":n["id"],"lat":n["lat"]+.0015,"lon":n["lon"]+.0015})

UTILITY_CAPACITY={"Water":80,"Electricity":65,"Drainage":55}
UTILITY_DEPTH={"Water":2.2,"Electricity":1.1,"Drainage":2.8}
UTILITY_COSTS={}
for k,kind in enumerate(("Water","Electricity","Drainage")):
    UTILITY_COSTS[kind]=[round(edge[2]*(1+(k*.13)+((i*7)%11)*.025),2) for i,edge in enumerate(ROAD_PAIRS)]
