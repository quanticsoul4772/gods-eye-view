# Datacenters

OpenStreetMap-derived datacenter features bundled for the local infrastructure
layer.

- Source: OpenStreetMap contributors
- License: Open Database License (ODbL) 1.0
- Feature count: 4,278
- Runtime file: `datacenters.geojsonl`

The public-release snapshot removes contact-oriented tags such as email, phone,
fax, mobile, and WhatsApp values. The application does not display or depend on
those fields; it uses feature identity, geometry, name, operator, and capacity
metadata. The remaining derived database continues to be distributed under
ODbL 1.0 with the required OpenStreetMap attribution.

The original extraction date and query were not recorded alongside this
snapshot. Future refreshes should record both before replacing the file.

## Norway refresh

Features inside Geofabrik's Norway boundary (`norway.poly`, with Svalbard) come
from a newer extract than the rest of the file. Contact tags are dropped as above.

- Extract: Geofabrik `norway-261005.osm.pbf`, OSM data
  2026-10-05T20:21:35Z, MD5 `1d2cfdeb98980fce11b8891d0f9146c0`
- Filter: `osmium tags-filter nwr/telecom=data_center nwr/building=data_center`

## Entries left out

These are tagged `telecom=data_center` in OpenStreetMap, but their own name or
description says something else; checked against OpenStreetMap on 2026-12-29.
Two of them (`way/156266896`, `way/185576073`) no longer carry the tag there.
Leave the list out again in a refresh, unless an entry has become a real
datacenter by then.

- `node/13719824868`: PhoenixGroup
- `way/1091444209`: Ingresos Club Axion
- `way/1332106440`: Centro de Entrenamiento Tecnológico
- `node/4270037002`: DEL PRADO .com.ec
- `way/1026558508`: Centro de Dirigentes Lojistas de Campos dos Goytacazes - CDL
- `node/2868452750`: Laboratório de Programação
- `node/7578821329`: All About Serving Process Server
- `way/903642490`: Family History Center
- `way/156266896`: Archivo Judicial
- `node/12832532089`: Sala E
- `way/1433879104`: CENTRO CONCILIACION DE LA UNIVERSIDAD DE SANTANDER
- `way/1433879105`: Programa desarrollo y paz del Cesar
- `node/10567817971`: Brandaleone Lab for Data and Visualization
- `node/7264976991`: Agricultural and Biological Engineering
- `node/7264976228`: Learning GIS!
- `node/8641856300`: Chick-fil-A Hiring Center
- `way/734813487`: Grade 1 classes
- `node/1690221178`: BT Games
- `way/455411492`: Computer Labs
- `node/13401769769`: Foto Copy  kampus 2 UBH
- `node/9026748513`: Lab Komputer
- `node/13286215475`: College Of Natural & Applied Sciences Laboratory Complex
- `node/11114729904`: الهيكل الخاص الهدى لتقديم الدروس الخصوصية
- `node/5516773584`: Archivio di Stato di Caserta
- `way/185576073`: Archivio di Stato
- `node/11822939313`: E. D. Accounting Siena
- `node/10020456958`: مركز خدمات لشركة ارامكس
- `node/11585032609`: شعبة اللجان الطبية
- `node/8542011751`: Nova Shop
- `node/8745353247`: ORANGE STORE
- `node/9793666222`: تربية المقدادية
- `node/8567510232`: akshaya centre
- `node/7464548386`: Akshaya Centre, Thripperumthura
- `node/8888075302`: Kuzhivilakonam Resident Welfare Society
- `node/7334643448`: Akshaya
- `node/7339689575`: Akshaya Centre, Thottuva, Kuravilangad
- `node/7463694084`: Common dervice centre
- `node/7309643867`: st marys press
- `node/7309786609`: adharam writing center
- `way/799315142`: RMS Dish Service Center
- `way/982235412`: Akshaya E Center
- `node/9084091880`: Akshaya E Center
- `way/798253232`: Akshaya Centre, Palluruthy
- `node/7750482363`: Akshaya Centre
- `node/6728930318`: Akshaya Center , Maikavu
- `way/1360627890`: naibe- numerology, tarot and reiki
- `node/12153669042`: Manoj Data Recovery services
- `node/12165563120`: karachi massage center & Spa
- `node/12137939426`: Translation Zone
- `way/1037281743`: انبار مغزه
- `node/9741069825`: فرمانداری شهرستان دلفان
- `node/9741069824`: مرکز تعویض پلاک
- `node/12596261783`: royal computer and training centre
- `node/12043778391`: AL NASR TYPING CENTER
- `node/13547468444`: مدرسه یاران مهدی
- `way/835661484`: İT kursu
- `node/8985863063`: Adhaar Seva Kendra
- `node/12597575930`: INSURENCE SURVICE CENTRE
- `node/12631221156`: Chayya computers works
- `node/12848410071`: csc computer classes
- `node/8886930999`: computer cafe
- `node/9782477368`: Central Computer Lab
- `node/13354931908`: computer lab
- `node/13232462034`: Statistics Coordination Office, Jumla
- `node/2161096396`: Association ReptiGo
- `node/10939660647`: MAF War Gaming Simulation Center
- `way/206823814`: 澳門檔案館 Arquivo de Macau
- `node/13522630906`: mee computer education
- `node/10182165798`: Community Information Center
- `node/7074557136`: 长沙市交通事故快处快赔服务中心
- `node/7075542867`: 中南大学后勤生活服务中心
- `node/7074394965`: 联想售后服务中心(银盆路店)
- `node/8670268773`: 立岭驾驶人服务中心
- `way/1345688742`: 苏尼特左旗档案局
