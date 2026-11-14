# Guard Lite hardware

[Minew’s MBT01 product page](https://www.minew.com/product/mbt01-anti-tamper-asset-tag/) describes a Bluetooth asset tag with an anti-tamper button and default iBeacon/Eddystone firmware. Confirm exact hardware revision, firmware and payload documentation with the supplier before procurement.

StayProof has no independent hardware results. ESP32 ingestion, tamper payload interpretation, door sensor correlation, battery reporting and reliability are pending physical validation. RSSI and gaps in observation can reflect shielding, interference, power loss or gateway placement. They do not prove asset movement or exit crossing.

In Phase 6, record firmware, placements and ground truth. Test removal, occlusion, gateway and network loss, power recovery, low battery and normal occupancy. Measure missed events, false alerts, end-to-end latency and duplicate behavior before making commercial claims.
