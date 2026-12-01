company: INVT EC160 G+7 Wiring Diagram (ARD)
manual: INVT EC160A
Verified transcription of "INVT WIRING DAIGRAM.pdf": G+7 -- AUTO DOOR -- 1 REED (ENCODER) -- INVT EC160 ARD base panel.
File name must match the PDF name. Each `<!-- page: N -->` block replaces the jumbled pdf.js text of that PDF page.
Convention: "terminal = WIRE LABEL". Terminals with the same wire label are connected. "-" = unused / not labelled.

<!-- page: 1 -->
# Page 1 — Terminal blocks TB1 to TB4 (INVT EC160, G+7 auto door, 1 reed with encoder, ARD base)
Lift serves ground + 7 floors. Positioning by encoder with one level reed (door zone). ARD = automatic rescue device.

### TB1 — Terminal block 1: main supply, motor, brake, fan, extra 230V, braking resistor
- TB1-1 = R
- TB1-2 = Y
- TB1-3 = B: 3 phase supply (main)
- TB1-4 = - (unlabelled, inside the main supply group)
- motor, 3 phase, motor body earthed:
  - TB1-5 = U
  - TB1-6 = V
  - TB1-7 = W
- TB1-8 = BR+, TB1-9 = BR-: brake, 110V DC (from bridge card 3 BR+, 4 BR-).
- TB1-10 = FN, TB1-11 = N1: auto fan, 230V AC (FN switched by the FAN relay, P -> FN).
- TB1-12 = P1, TB1-13 = N1: extra 230V AC.
- TB1-14 = DBR1, TB1-15 = DBR2: DBR, dynamic braking resistor (to inverter terminals (+) DBR1 and PB DBR2).

### TB2 — Terminal block 2: 110V AC safety circuit
- TB2-1 = 110, TB2-2 = PIT: pit emergency stop (PIT E.STOP), 110V AC.
- TB2-3 = OSG, TB2-4 = OSG: over speed governor switch, 110V AC.
- TB2-5 = T-FINAL, TB2-6 = T-FINAL: top final limit, 110V AC.
- TB2-7 = B-FINAL, TB2-8 = B-FINAL: bottom final limit, 110V AC.
- TB2-9 = FINAL, TB2-10 = CIL: cabin lock (car door lock), 110V AC.
- TB2-11 = CIL, TB2-12 = LIL: landing lock (landing door locks), 110V AC.
- FINAL is the coil A1 of the MAIN contactor. CIL and LIL go to the inverter safety / door lock inputs DC2 to DC5. The pairs are wired in series to form the safety chain (110 -> pit stop -> OSG -> top final -> bottom final -> FINAL -> cabin lock -> CIL -> landing lock -> LIL); check the exact series links on site because the drawing shows only the terminal pairs.

### TB3 — Terminal block 3: 24V DC inputs (shaft and inspection)
- TB3-1 = 24V.
- TB3-2 = DZ (N.O.): level sensor (door zone reed) -> inverter input S2.
- TB3-3 = UFC (N.C.): up final cut switch -> inverter input S12.
- TB3-4 = DFC (N.C.): down final cut switch -> inverter input S13.
- TB3-5 = USL (N.C.): top slow limit switch -> inverter input S14.
- TB3-6 = DSL (N.C.): bottom slow limit switch -> inverter input S15.
- TB3-7 = INS1 (N.C.): common feed of the inspection control box. Through the INS/NOR switch it becomes INS -> inverter input S9.
- TB3-8 = I-UP (N.O.): inspection UP push button -> inverter input S10.
- TB3-9 = I-DN (N.O.): inspection DOWN push button -> inverter input S11.
- TB3-10 = FIRE (N.O.): fire switch -> inverter input S18.
- TB3-11 = STOP (N.O.). The drawing does not show an inverter input for STOP.
- TB3-12 = OL (N.O.): overload switch -> voice card terminal O/L. The drawing does not show an inverter input for OL.
- TB3-13 = ARD (N.O.): ARD (rescue) running signal -> inverter input S22.

### TB4 — Terminal block 4: CAN serial link, 24V supply, OSG remote
- TB4-1 = CAN +, TB4-2 = CAN -: serial connection (CAN bus) to the car top board EC-PI (inverter CARH / CARL).
- TB4-3 = -, TB4-4 = -.
- TB4-5, TB4-6, TB4-7 = 0V.
- TB4-8, TB4-9, TB4-10 = 24V.
- TB4-11 = RUN, TB4-12 = STOP: OSG (over speed governor remote trip / reset coil commands, from the inspection control box V1 switches).

<!-- page: 2 -->
# Page 2 — INVT EC160 inverter / controller terminal connections (G+7 auto door, ARD base)

### INVT EC160 digital inputs S1 to S24
- S1 = -
- S2 = DZ (door zone / level reed, TB3-2)
- S3 = -
- S4 = RF (motor contactor feedback, NC contact 24V -> RF)
- S5 = SF (not wired on the contactor sheet)
- S6 = BF (brake contactor feedback, NC contact 24V -> BF)
- S7 = -, S8 = -.
- S9 = INS (inspection)
- S10 = I-UP (inspection up)
- S11 = I-DN (inspection down)
- S12 = UFC (up final cut)
- S13 = DFC (down final cut)
- S14 = USL (top slow)
- S15 = DSL (bottom slow)
- S16 = -, S17 = -.
- S18 = FIRE
- S19 = RE (motor contactor NO feedback, RE -> 24V)
- S20 = -
- S21 = -
- S22 = ARD (rescue mode)
- S23 = MRO (machine room operation / electrical rescue, from inspection box MRO switch)
- S24 = -
- 24V- = 0V, 24V+ = 24V (input supply).

### INVT EC160 control terminals (bottom row)
- 24V = 24V, COM = 0V.
- MODH = -, MODL = - (Modbus, unused).
- CARH = CAN+, CARL = CAN- (car communication to EC-PI car top board via TB4-1 / TB4-2).

### INVT EC160 high voltage safety inputs DC1 to DC5 (110V AC)
- DC1 = FINAL1 (safety circuit after the MAIN contactor aux contact).
- DC2 = CIL, DC3 = CIL (cabin lock).
- DC4 = LIL, DC5 = LIL (landing lock).
- DC- = 0110 (110V AC common / neutral).

### INVT EC160 relay outputs Y1 to Y6
- Y1 = RUN, COM1 = LIL: RUN output, powered from the lock circuit LIL (110V AC available only with the doors locked). The MOTOR contactor coil is labelled RUN1; the drawing does not show the link between RUN and RUN1, check on site.
- Y2 = BR, COM2 = LIL: brake output -> BRAKE contactor coil A1 (BR).
- Y3 = FAN, COM3 = 0V: fan output -> FAN relay coil (-).
- Y4 / COM4, Y5 / COM5, Y6 / COM6: unused.

### INVT EC160 power terminals
- braking resistor. (-) = - (unused):
  - (+) = DBR1
  - PB = DBR2
- input from the line choke output:
  - R = R3
  - S = Y3
  - T = B3
- output to the MOTOR contactor (L1, L2, L3):
  - U = U1
  - V = V1
  - W = W1
- Earth terminal = E.

<!-- page: 3 -->
# Page 3 — Power supply: SPP, SMPS, 600VA transformer, MCB1, RCCB, line choke (INVT G+7 ARD base)

### Single phase preventer (SPP)
- Inputs:
  - R = R1
  - Y = Y1
  - B = B1
- Contact set 1: NC = -, C = R1, NO = R4
- Contact set 2: NC = -, C = Y1, NO = Y4
- R4 and Y4 (transformer primary) are live only with a healthy 3 phase supply.

### S.M.P.S. (24V DC)
- L = 130
- N = 0110
- E = earth. Output 24V and 0V

### 600VA transformer
- Primary taps: tap 0V = R4, tap 215V = unused, tap 230V = unused, tap 380V = unused, tap 415V = Y4, tap 440V = unused. Primary connected R4-Y4 on the 0-415V taps.
- Secondary 230V winding: 0V -> N, 230V -> 230 (feeds the RCCB, which gives P and N1 for fan and extra 230V).
- Secondary 110V winding: 0V -> 0110, 110V -> 110, 120V -> 120, 130V -> 130.

### MCB1
- One side R1, Y1, B1; other side R, Y, B (incoming supply TB1-1 to TB1-3).

### RCCB (2 pole)
- Top 230 and N, bottom P and N1. P / N1 = protected 230V AC for the fan relay and TB1 extra outlet.

### LINE CHOKE (input reactor)
- R: input R2 -> output R3. Y: input Y2 -> output Y3. B: input B2 -> output B3.
- R2 / Y2 / B2 come from the MAIN contactor; R3 / Y3 / B3 go to the inverter R / S / T.

<!-- page: 4 -->
# Page 4 — MAIN, MOTOR and BRAKE contactors and FAN relay (INVT G+7 ARD base)

### MAIN contactor (110V AC coil)
- Main poles: L1 R1 -> T1 R2, L2 Y1 -> T2 Y2, L3 B1 -> T3 B2.
- Aux NO: FINAL -> FINAL1 (FINAL1 -> inverter DC1). Aux NC: - / -.
- Coil A1 = FINAL (end of the TB2 safety circuit), A2 = 0110.

### MOTOR contactor (110V AC coil) — between inverter output and motor
- Main poles: L1 U1 -> T1 U, L2 V1 -> T2 V, L3 W1 -> T3 W.
- Aux NO: BR11 -> 120 (brake contactor supply only when the motor contactor is closed).
- Aux NC: 24V -> RF (feedback to inverter S4: closed when the contactor is OFF).
- Coil A1 = RUN1, A2 = 0110.
- Second aux block (top terminal / bottom terminal): NO contact: - / W. NC contact: U / W. NC contact: V / W. NO contact: RE / 24V.
- The two NC contacts short motor terminals U-W and V-W when the motor contactor is off (motor winding shorting). The NO contact RE -> 24V is the "contactor closed" feedback to inverter S19

### BRAKE contactor (110V AC coil)
- Main poles: L1 BR11 -> T1 BRK1, L2 0110 -> T2 BRK2 (AC to the bridge card), L3 UA1 -> T3 UA.
- Aux NO: DA1 -> DA. Aux NC: 24V -> BF (brake feedback to inverter S6).
- Coil A1 = BR (inverter Y2), A2 = 0110.

### FAN relay (24V DC coil, 2 changeover)
- Coil: + = 24V, - = FAN (inverter Y3).
- Contact 1: NC = -, C = P, NO = FN (230V to the auto fan TB1-10). Contact 2 unused

<!-- page: 5 -->
# Page 5 — Bridge card, voice card, inspection control box (INVT G+7 ARD base)

### Bridge card (BC) — brake rectifier
- 1 (~) = BRK1, 2 (~) = BRK2: AC input from the BRAKE contactor.
- 3 (+) = BR+, 4 (-) = BR-: DC output to the brake (TB1-8, TB1-9).
- 5 (-), 6 (+), 7 (~), 8 (~): unused.

### Voice card (VC)
- COM = COM
- A = A
- B = B
- C = C
- D = D
- E = E
- F = F
- G = G (floor code from the car top board)
- H = -
- ARD = -
- UP = UP
- DN = DN (direction)
- ILB = -
- O/L = OL (overload, TB3-12)
- 24V = 24V
- GND = 0V
- SPK, SPK = speaker output

### Inspection control box (switch wiring)
- INS1 -> N.C. contact (INS/NOR switch) -> INS. Normal mode keeps INS1-INS closed; inspection opens it.
- INS1 -> N.O. push button (INS-UP) -> I-UP.
- INS1 -> N.O. push button -> I-DN.
- MRO -> N.O. switch -> 24V (machine room operation, inverter S23).
- V1 -> N.O. -> 24V.
- V1 -> N.O. -> RUN (OSG RUN, TB4-11).
- V1 -> N.O. -> STOP (OSG STOP, TB4-12).

<!-- page: 6 -->
# Page 6 — Car top box: EC-PI car top board (INVT G+7 ARD base)

### EC-PI CJ1 — car inputs (door, buttons, cabin calls)
- 24V = 24V, COM = 0V.
- L1 = DOP (door open button)
- L2 = DCP (door close button)
- L3 = DOL (door open limit)
- L4 = DCL (door close limit)
- L5 = SENS (door safety sensor / light curtain)
- L6 = ATT (attendant)
- L7 = COP STOP (car operating panel stop)
- L8 = C0 (cabin call button, floor 0)
- L9 = C1 (cabin call button, floor 1)
- L10 = C2 (cabin call button, floor 2)
- L11 = C3 (cabin call button, floor 3)
- L12 = C4 (cabin call button, floor 4)
- L13 = C5 (cabin call button, floor 5)
- L14 = C6 (cabin call button, floor 6)
- L8 to L14 are the cabin call buttons C0 to C6.

### EC-PI CJ4 — CAN communication
- CANH = CAN +
- CANL = CAN -
- PE = earth
- Connects to inverter CARH / CARL via TB4-1 / TB4-2.
- CJ2 (L15 to L26) and CJ3 (L27 to L35), CJ5 (COM): unused.

### EC-PI CJ6 — door operator outputs
- Y7 = DOPEN
- Y8 = DCLOSE
- Y9 = -
- YM1 = DRCOM (door drive common)

### EC-PI CJ7 — display and arrow outputs
- T10 = A
- T11 = B
- T12 = C
- T13 = D
- T14 = E
- T15 = F
- T16 = G (7 segment)
- COM1 = 0V
- T17 = -
- T18 = UA (up arrow)
- T19 = DA (down arrow)
- T20 = -
- T21 = -
- T22 = -
- COM1 = 0V
