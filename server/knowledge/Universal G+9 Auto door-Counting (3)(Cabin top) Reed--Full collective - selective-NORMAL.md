company: HEER G+9 Auto Door Wiring Diagram
manual: *
Verified transcription of "Universal G+9 Auto door-Counting (3)(Cabin top) Reed--Full collective - selective-NORMAL.pdf"
(HEER Technology and Control, Ahmedabad). File name must match the PDF name. Each `<!-- page: N -->` block replaces
the jumbled pdf.js text of that PDF page. Convention: "terminal = WIRE LABEL". Terminals with the same wire label
are connected to each other. "-" means the terminal is unused / not labelled in the drawing.

<!-- page: 1 -->
# Page 1 — Terminal blocks TB1 to TB8 (HEER G+9 auto door, counting with 3 cabin-top reeds, full collective selective)
Panel: HEER Technology and Control, Ahmedabad. Drawing title: G+9 -- AUTO DOOR -- COUNTING (3) (CABIN TOP) REED -- FULL COLLECTIVE-SELECTIVE. Lift serves ground + 9 floors (landings 0 to 9).

### TB1 — Terminal block 1: main supply, machine motor, brake
- incoming 3 phase 415V AC, 50 Hz supply (R, Y, B phases and neutral N):
  - TB1-1 = R
  - TB1-2 = Y
  - TB1-3 = B
  - TB1-4 = N
- machine (traction motor), 3 phase 415V AC, motor body earthed:
  - TB1-5 = U
  - TB1-6 = V
  - TB1-7 = W
- TB1-8 = BR+, TB1-9 = BR-: brake coil, 110V DC (DC comes from the bridge card terminals 3 BR- and 4 BR+).

### TB2 — Terminal block 2: fan, extra 230V, final limit, door locks, final cut, slow limits
- TB2-1 = FN, TB2-2 = N: auto fan (cabin fan), 230V AC. FN is switched by the relay card FAN relay (relay card terminal 16 FN, 17 P).
- TB2-3 = P, TB2-4 = N: extra 230V AC outlet. P comes through the FUSE (fuse input R2, output P).
- TB2-5 = 110, TB2-6 = FINAL: final limit circuit, 110V AC. FINAL feeds the coil A1 of the FINAL contactor.
- Landing / cabin door lock contacts (N.O.), 110V AC:
  - TB2-7 = 110 (110V AC feed to the lock contacts)
  - TB2-8 = C110 (cabin / car lock return, energises the CAR LOCK (CIL) relay coil)
  - TB2-9 = L110 (landing lock return, energises the landing lock (LIL) relay coil)
- TB2-10 = UFC (N.C.), TB2-11 = DFC (N.C.): up / down final cut. UFC energises the UFC relay coil, DFC energises the DFC relay coil.
- TB2-12 = USL (N.C., top slow), TB2-13 = DSL (N.C., bottom slow): top / bottom slow limit switches. USL energises the USL relay coil, DSL energises the DSL relay coil.

### TB3 — Terminal block 3: safety / mode inputs and reed sensors (24V DC logic, switch to 0V)
- TB3-1 = 0V (common).
- TB3-2 = STOP (N.O.) -> INPUT-1 pin 101.
- TB3-3 = ATTN (N.O.), attendant -> INPUT-1 pin 102.
- TB3-4 = INS (N.O.), inspection -> INPUT-1 pin 103 (as INSP); also the inspection relay coil (-) and inspection card terminal 2.
- TB3-5 = FIRE (N.O.), fire mode -> INPUT-1 pin 104.
- TB3-6 = NS (N.O.), non-stop -> INPUT-1 pin 105.
- TB3-7 = DOF (N.O.), LEVEL reed (door zone / floor level) -> INPUT-1 terminal ST; also DOF relay coil (-).
- TB3-8 = RU (N.O.), UP reed -> INPUT-1 terminal RU.
- TB3-9 = RD (N.O.), DOWN reed -> INPUT-1 terminal RD.
TB3-7, 8, 9 are the three cabin-top reed sensors used for floor counting ("Counting (3) reed").

### TB4 — Terminal block 4: cabin call buttons (car operating panel)
- TB4-1 = 0V (common).
- TB4-2 = C0 (cabin call button, floor 0)
- TB4-3 = C1 (cabin call button, floor 1)
- TB4-4 = C2 (cabin call button, floor 2)
- TB4-5 = C3 (cabin call button, floor 3)
- TB4-6 = C4 (cabin call button, floor 4)
- TB4-7 = C5 (cabin call button, floor 5)
- TB4-8 = C6 (cabin call button, floor 6)
- TB4-9 = C7 (cabin call button, floor 7)
- TB4-10 = C8 (cabin call button, floor 8)
- TB4-11 = C9 (cabin call button, floor 9)
- All are N.O. push buttons: cabin call for floors 0 to 9.
- Each cabin call line goes to INPUT-1 (C0 on pin 112 up to C9 on pin 121) and to OUTPUT-1 (C0 on pin 12 up to C9 on pin 21, call registered lamp).

### TB5 — Terminal block 5: landing call for DOWN
- TB5-1 = L1-DN (landing DOWN call button at floor 1)
- TB5-2 = L2-DN (landing DOWN call button at floor 2)
- TB5-3 = L3-DN (landing DOWN call button at floor 3)
- TB5-4 = L4-DN (landing DOWN call button at floor 4)
- TB5-5 = L5-DN (landing DOWN call button at floor 5)
- TB5-6 = L6-DN (landing DOWN call button at floor 6)
- TB5-7 = L7-DN (landing DOWN call button at floor 7)
- TB5-8 = L8-DN (landing DOWN call button at floor 8)
- TB5-9 = L9-DN (landing DOWN call button at floor 9)
- All N.O. push buttons (no down button at ground floor 0).
- Inputs: INPUT-1 pins 122 to 130. Outputs (lamps): OUTPUT-1 pins 22 to 30.

### TB6 — Terminal block 6: landing call for UP
- TB6-1 = L0-UP (landing UP call button at floor 0)
- TB6-2 = L1-UP (landing UP call button at floor 1)
- TB6-3 = L2-UP (landing UP call button at floor 2)
- TB6-4 = L3-UP (landing UP call button at floor 3)
- TB6-5 = L4-UP (landing UP call button at floor 4)
- TB6-6 = L5-UP (landing UP call button at floor 5)
- TB6-7 = L6-UP (landing UP call button at floor 6)
- TB6-8 = L7-UP (landing UP call button at floor 7)
- TB6-9 = L8-UP (landing UP call button at floor 8)
- All N.O. push buttons (no up button at top floor 9).
- Inputs: INPUT-1 pins 131 to 139. Outputs (lamps): OUTPUT-1 pins 31 to 39.

### TB7 — Terminal block 7: 7 segment display, direction arrows, speaker, extra 24V
- TB7-1 = 24V (display common supply).
- 7 segment display segments, each a 0V switched output (from OUTPUT-1 pins 1 to 7):
  - TB7-2 = A
  - TB7-3 = B
  - TB7-4 = C
  - TB7-5 = D
  - TB7-6 = E
  - TB7-7 = F
  - TB7-8 = G
- TB7-9 = BC (0V switched) -> OUTPUT-1 pin 40 and voice card terminal 10.
- TB7-10 = UA (up arrow, 0V switched), TB7-11 = DA (down arrow, 0V switched).
- TB7-12 = SPK, TB7-13 = SPK: speaker (from voice card terminals 18, 19).
- TB7-14 = 0V, TB7-15 = 24V: extra 24V DC supply.

### TB8 — Terminal block 8: door drive (auto door operator)
- TB8-1 = 0V.
- TB8-2 = SENS (N.O.), door safety sensor / light curtain -> INPUT-1 pin 106.
- TB8-3 = DOP (N.O.), door open push button -> INPUT-1 pin 107.
- TB8-4 = DCP (N.O.), door close push button -> INPUT-1 pin 111.
- TB8-5 = DOL (N.O.), door open limit -> INPUT-1 pin 110.
- TB8-6 = DCL, door close limit -> INPUT-1 pin 108.
- door drive command outputs (open, close, common) from the relay card DO / DC relays (relay card 13 DOPEN1, 15 DCLOSE, 14 DRCOM). DOPEN comes through the DOF relay N.O. contact (DOPEN1 -> DOPEN):
  - TB8-7 = DOPEN
  - TB8-8 = DCLOSE
  - TB8-9 = DRCOM

<!-- page: 2 -->
# Page 2 — Power circuit: SPP, SMPS, 350VA transformer, MCB, fuse, FINAL contactor, BRAKE contactor (HEER G+9 auto door)
Note: the title on this sheet reads "AUTO DOOR--COUNTING (3)(CABIN TOP)REED--DOWN COLLECTIVE" while every other sheet reads FULL COLLECTIVE-SELECTIVE.

### Single phase preventer (SPP)
- Sensing inputs:
  - R = R1
  - Y = Y1
  - B = B1
- Contact set 1: NC = -, C = R1, NO = R3
- Contact set 2: NC = -, C = Y1, NO = Y3
- When all three phases are healthy the NO contacts close, so R3 and Y3 (transformer primary supply) are live only with a healthy 3 phase supply. A phase failure / reversal removes control power.

### MCB1 (3 pole main breaker)
- One side R1, Y1, B1; other side R, Y, B (R, Y, B = incoming supply on TB1-1, 2, 3).

### FUSE
- Input R2, output P. P = extra 230V AC on TB2-3 and relay card terminal 17 (fan supply).

### S.M.P.S. (24V DC power supply)
- 1 L = 0110, 2 N = 130, 3 E = earth (E): input is the 130V AC transformer secondary (0110 to 130)
- 4 = 24V, 5 = 0V: 24V DC output for all logic, cards and 24V relays.

### 350VA transformer
- Primary (input) taps: tap 0 = R3, tap 220 = unused, tap 230 = unused, tap 415 = Y3, tap 440 = unused. So the primary is connected R3-Y3 on the 0-415V taps.
- Secondary 1A winding: 0 -> 09V, 9 -> 9V(X). 9V AC supply (through the FINAL contactor aux contact 9V(X) -> 9V, then to the control card 21 09V, 22 9V).
- Secondary 2A winding: 0 -> 0110(X), 110 -> 110, 120 -> 120, 130 -> 130. 0110 / 0110(X) is the 110V AC neutral (return); 110 is the 110V control line; 120 and 130 feed the brake bridge and the SMPS.

### FINAL contactor (110V AC coil)
- Main poles: L1 R1 -> T1 R2; L2 Y1 -> T2 Y2; L3 B1 -> T3 B2.
- Aux NO: 0110(X) -> 0110 (switches the 110V AC neutral to all 110V relay coils).
- Aux NO: 9V(X) -> 9V.
- Coil A1 = FINAL (from TB2-6, final limit circuit), A2 = 0110(X).
- If the FINAL limit circuit (TB2-5 110 / TB2-6 FINAL) opens, the FINAL contactor drops: main power R2/Y2/B2 and the 0110 control neutral are removed. This FINAL limit is a different circuit from the up / down final cut switches UFC / DFC (TB2-10, TB2-11), which only drop the UFC / DFC relays.

### BRAKE contactor (110V AC coil, 6A/9A)
- L1 0110 -> T1 BRK1; L2 120 -> T2 BRK2 (AC supply to the brake bridge rectifier).
- L3 UA1 -> T3 UA; aux NO DA1 -> DA (up / down arrow outputs from OUTPUT-1 pins 8 and 9 pass to TB7-10 UA and TB7-11 DA only while the brake contactor is on).
- Coil A1 = BR2 (end of the lock chain BR0 -> BR1 -> BR2), A2 = 0110.

<!-- page: 3 -->
# Page 3 — Control card (C) with LCD and I/O card-1 (HEER G+9 auto door)

### Control card (C) — left 3 pin connector
- 1 = CIL (cabin lock signal)
- 2 = LIL (landing lock signal)
- 3 = 0110 (110V AC neutral)
- Used by the control card to monitor the door lock circuit.

### Control card (C) — bottom terminals 4 to 22
- 4 = 0V, 5 = 24V (power from SMPS).
- 6 = SS (slow speed command) -> relay card 27 SS.
- 7 = -.
- 8 = UP (up command) -> UFC relay contact C (UP -> UP1 -> relay card 25 UP1).
- 9 = -.
- 10 = COM -> relay card 26 COM.
- 11 = DOWN (down command) -> DFC relay contact C (DOWN -> DOWN1 -> relay card 24 DOWN1).
- 12 = FAN -> relay card 18 FAN.
- 13 = -, 14 = -.
- these are named LCD-15 to LCD-19 on the INPUT-1 sheet and connect to INPUT-1 side terminals 1 to 5:
  - 15 = USL2
  - 16 = DSL2
  - 17 = DOF1
  - 18 = RU1
  - 19 = RD1
- 20 = -.
- 21 = 09V, 22 = 9V (9V AC supply from the transformer 1A winding).

### Control card (C) — other parts
- CONNECTOR-1 and CONNECTOR-2 (ribbon cables to the I/O cards), LCD DISPLAY, push buttons UP, ENTER, DOWN for menu / parameter setting.

### I/O CARD-1
- Ribbon connectors A, B, C, D and CONNECTOR-1 (to control card).
- Power terminal: + = 24V, - = 0V.
- Connectors A and B carry the OUTPUT-1 pins 1 to 40; connectors C and D carry the INPUT-1 pins 101 to 140.

<!-- page: 4 -->
# Page 4 — OUTPUT-1 pin list (HEER-06 I/O card, connectors A and B) (HEER G+9 auto door, MRL)
Columns: pin = signal, connected from / to. Power: + = 24V, - = 0V.

### OUTPUT-1 pins 1 to 11 (display, arrows, door relays)
- Pin 1 = A -> TB7-2
- Pin 2 = B -> TB7-3
- Pin 3 = C -> TB7-4
- Pin 4 = D -> TB7-5
- Pin 5 = E -> TB7-6
- Pin 6 = F -> TB7-7
- Pin 7 = G -> TB7-8 (7 segment display segments)
- Pin 8 = UA1 -> BRAKE contactor (L3 UA1 -> T3 UA -> TB7-10 up arrow).
- Pin 9 = DA1 -> BRAKE contactor (aux NO DA1 -> DA -> TB7-11 down arrow).
- Pin 10 = DCR -> relay card terminal 20 (DCR, door close relay).
- Pin 11 = DOR -> relay card terminal 21 (DOR, door open relay).

### OUTPUT-1 pins 12 to 21 (cabin call registered lamps)
- Pin 12 = C0 -> TB4-2 (cabin call button, floor 0)
- pin 13 = C1 -> TB4-3 (cabin call button, floor 1)
- pin 14 = C2 -> TB4-4 (cabin call button, floor 2)
- pin 15 = C3 -> TB4-5 (cabin call button, floor 3)
- pin 16 = C4 -> TB4-6 (cabin call button, floor 4)
- pin 17 = C5 -> TB4-7 (cabin call button, floor 5)
- pin 18 = C6 -> TB4-8 (cabin call button, floor 6)
- pin 19 = C7 -> TB4-9 (cabin call button, floor 7)
- pin 20 = C8 -> TB4-10 (cabin call button, floor 8)
- pin 21 = C9 -> TB4-11 (cabin call button, floor 9)

### OUTPUT-1 pins 22 to 30 (landing DOWN call lamps)
- Pin 22 = L1-DN -> TB5-1 (landing DOWN call button at floor 1)
- pin 23 = L2-DN -> TB5-2 (landing DOWN call button at floor 2)
- pin 24 = L3-DN -> TB5-3 (landing DOWN call button at floor 3)
- pin 25 = L4-DN -> TB5-4 (landing DOWN call button at floor 4)
- pin 26 = L5-DN -> TB5-5 (landing DOWN call button at floor 5)
- pin 27 = L6-DN -> TB5-6 (landing DOWN call button at floor 6)
- pin 28 = L7-DN -> TB5-7 (landing DOWN call button at floor 7)
- pin 29 = L8-DN -> TB5-8 (landing DOWN call button at floor 8)
- pin 30 = L9-DN -> TB5-9 (landing DOWN call button at floor 9)

### OUTPUT-1 pins 31 to 40 (landing UP call lamps, BC)
- Pin 31 = L0-UP -> TB6-1 (landing UP call button at floor 0)
- pin 32 = L1-UP -> TB6-2 (landing UP call button at floor 1)
- pin 33 = L2-UP -> TB6-3 (landing UP call button at floor 2)
- pin 34 = L3-UP -> TB6-4 (landing UP call button at floor 3)
- pin 35 = L4-UP -> TB6-5 (landing UP call button at floor 4)
- pin 36 = L5-UP -> TB6-6 (landing UP call button at floor 5)
- pin 37 = L6-UP -> TB6-7 (landing UP call button at floor 6)
- pin 38 = L7-UP -> TB6-8 (landing UP call button at floor 7)
- pin 39 = L8-UP -> TB6-9 (landing UP call button at floor 8)
- Pin 40 = BC -> TB7-9 and voice card terminal 10. Changed pin note: BC moved from pin 085 to pin 40 (085 ----> 40).

<!-- page: 5 -->
# Page 5 — INPUT-1 pin list (HEER-06 I/O card, connectors C and D) (HEER G+9 auto door, MRL)
Inputs are N.O. contacts to 0V. Power: + = 24V from SMPS.

### INPUT-1 pins 101 to 111 (safety, mode and door inputs)
- Pin 101 = STOP <- TB3-2
- Pin 102 = ATTN <- TB3-3
- Pin 103 = INSP <- TB3-4 (INS)
- Pin 104 = FIRE <- TB3-5
- Pin 105 = NS <- TB3-6
- Pin 106 = SENS <- TB8-2
- Pin 107 = DOP <- TB8-3
- Pin 108 = DCL <- TB8-6
- Pin 109 = - (unused)
- Pin 110 = DOL <- TB8-5. Pin 111 = DCP <- TB8-4. Changed pin note: DCP moved from pin 181 to pin 111 (181 ----> 111).

### INPUT-1 pins 112 to 121 (cabin call buttons)
- Pin 112 = C0 <- TB4-2 (cabin call button, floor 0)
- 113 = C1 <- TB4-3 (cabin call button, floor 1)
- 114 = C2 <- TB4-4 (cabin call button, floor 2)
- 115 = C3 <- TB4-5 (cabin call button, floor 3)
- 116 = C4 <- TB4-6 (cabin call button, floor 4)
- 117 = C5 <- TB4-7 (cabin call button, floor 5)
- 118 = C6 <- TB4-8 (cabin call button, floor 6)
- 119 = C7 <- TB4-9 (cabin call button, floor 7)
- 120 = C8 <- TB4-10 (cabin call button, floor 8)
- 121 = C9 <- TB4-11 (cabin call button, floor 9)

### INPUT-1 pins 122 to 140 (landing call buttons)
- Down calls:
  - 122 = L1-DN <- TB5-1 (landing DOWN call button at floor 1)
  - 123 = L2-DN <- TB5-2 (landing DOWN call button at floor 2)
  - 124 = L3-DN <- TB5-3 (landing DOWN call button at floor 3)
  - 125 = L4-DN <- TB5-4 (landing DOWN call button at floor 4)
  - 126 = L5-DN <- TB5-5 (landing DOWN call button at floor 5)
  - 127 = L6-DN <- TB5-6 (landing DOWN call button at floor 6)
  - 128 = L7-DN <- TB5-7 (landing DOWN call button at floor 7)
  - 129 = L8-DN <- TB5-8 (landing DOWN call button at floor 8)
  - 130 = L9-DN <- TB5-9 (landing DOWN call button at floor 9)
- Up calls:
  - 131 = L0-UP <- TB6-1 (landing UP call button at floor 0)
  - 132 = L1-UP <- TB6-2 (landing UP call button at floor 1)
  - 133 = L2-UP <- TB6-3 (landing UP call button at floor 2)
  - 134 = L3-UP <- TB6-4 (landing UP call button at floor 3)
  - 135 = L4-UP <- TB6-5 (landing UP call button at floor 4)
  - 136 = L5-UP <- TB6-6 (landing UP call button at floor 5)
  - 137 = L6-UP <- TB6-7 (landing UP call button at floor 6)
  - 138 = L7-UP <- TB6-8 (landing UP call button at floor 7)
  - 139 = L8-UP <- TB6-9 (landing UP call button at floor 8)
- Pin 140 = - (unused).

### INPUT-1 side terminals (slow limits and reeds)
- FCT = USL1 <- USL relay (NC contact USL1, C 0V): top slow / top final-count input.
- FCB = DSL1 <- DSL relay (NC contact DSL1, C 0V): bottom slow / bottom final-count input.
- ST = DOF <- TB3-7 (level reed).
- RU = RU <- TB3-8 (up reed).
- RD = RD <- TB3-9 (down reed).

### INPUT-1 right side terminals (to control card LCD terminals)
- + = 24V <- SMPS.
- 1 = USL2 -> LCD-15 (control card terminal 15).
- 2 = DSL2 -> LCD-16.
- 3 = DOF1 -> LCD-17.
- 4 = RU1 -> LCD-18.
- 5 = RD1 -> LCD-19.

<!-- page: 6 -->
# Page 6 — Relay card (RC) (HEER G+9 auto door)
Relays on the card: SLOW, COM, UP, DOWN, BRAKE, LOCK, DO (door open), DC (door close), FAN.

### Relay card top terminals 18 to 27 (control inputs)
- 27 = SS (slow speed, from control card 6)
- 26 = COM (control card 10)
- 25 = UP1 (from UFC relay NO)
- 24 = DOWN1 (from DFC relay NO)
- 23 = BR (brake)
- 22 = 0V
- 21 = DOR (door open relay, from OUTPUT-1 pin 11)
- 20 = DCR (door close relay, from OUTPUT-1 pin 10)
- 19 = 24V
- 18 = FAN (from control card 12)

### Relay card bottom terminals 1 to 17 (contact outputs)
- slow speed contact output (DCOM is the drive / speed common):
  - 1 = DCOM
  - 2 = SLOW
  - 3 = (jumpered to terminal 1 in the drawing, DCOM loop)
- direction contacts FWD (up) / REV (down):
  - 4 = (jumpered to terminal 7)
  - 5 = -
  - 6 = FWD
  - 7 = (jumpered to 4)
  - 8 = REV
  - 9 = -
- brake / lock contacts. BR0 is the start of the brake chain (BR0 -> CIL relay -> BR1 -> LIL relay -> BR2 -> brake contactor coil). LOCK1 is the end of the lock signal chain (24V -> LOCK -> LOCK1):
  - 10 = BR0
  - 11 = 110
  - 12 = LOCK1
- door operator commands (DOPEN1 passes the DOF relay to become DOPEN on TB8-7; DCLOSE -> TB8-8; DRCOM -> TB8-9):
  - 13 = DOPEN1
  - 14 = DRCOM
  - 15 = DCLOSE
- 16 = FN, 17 = P: fan relay contact, switches P (230V) to FN (TB2-1 auto fan).

<!-- page: 7 -->
# Page 7 — Door lock relays (CIL, LIL) and final cut relays (UFC, DFC) (HEER G+9 auto door)

### CAR LOCK relay (CIL), 4 changeover, 110V AC coil
- Coil: C110 (cabin lock, TB2-8) and 0110.
- Contact 1: NC = -, C = 110, NO = CIL (gives CIL to control card connector pin 1)
- Contact 2: NC = -, C = BR0, NO = BR1 (brake chain)
- Contact 3: NC = -, C = 24V, NO = LOCK (lock signal chain)
- Contact 4: NC = -, C = DCOM, NO = BB1 (speed common chain)

### LANDING LOCK relay (LIL), 4 changeover, 110V AC coil
(The drawing labels this second relay "CAR LOCK (CIL)" too, but its coil is L110 and it outputs LIL, so it is the landing lock relay.)
- Coil: L110 (landing lock, TB2-9) and 0110.
- Contact 1: NC = -, C = 110, NO = LIL (gives LIL to control card connector pin 2)
- Contact 2: NC = -, C = BR1, NO = BR2 (brake chain; BR2 goes to the BRAKE contactor coil A1)
- Contact 3: NC = -, C = LOCK, NO = LOCK1 (relay card terminal 12)
- Contact 4: NC = -, C = BB1, NO = BB-NC

### Brake circuit and door lock chains (series, both doors must be locked)
- Brake: relay card BR0 -> CIL relay NO -> BR1 -> LIL relay NO -> BR2 -> BRAKE contactor coil. The brake cannot lift unless cabin door AND landing door locks are closed.
- Lock signal: 24V -> CIL relay NO -> LOCK -> LIL relay NO -> LOCK1 -> relay card 12.
- Speed common: DCOM -> CIL relay NO -> BB1 -> LIL relay NO -> BB-NC.

### UFC relay (up final cut), 2 changeover, 110V AC coil
- Coil: UFC (TB2-10, N.C. up final cut switch) and 0110.
- Contact 1: NC = -, C = UP, NO = UP1 (control card UP command passes to relay card 25 UP1 only while the up final cut is closed)
- Contact 2: unused.
- If the up final cut switch (UFC) opens: the UFC relay drops, its NO contact opens, the UP command no longer reaches the relay card (UP1), so the car cannot travel up. Down travel is not affected. The FINAL contactor is NOT affected by UFC (that is the separate FINAL limit on TB2-5 / TB2-6).

### DFC relay (down final cut), 2 changeover, 110V AC coil
- Coil: DFC (TB2-11, N.C. down final cut switch) and 0110.
- Contact 1: NC = -, C = DOWN, NO = DOWN1 (to relay card 24 DOWN1)
- Contact 2: unused.
- If the down final cut switch (DFC) opens: the DFC relay drops, the DOWN command no longer reaches the relay card (DOWN1), so the car cannot travel down. Up travel is not affected. The FINAL contactor is NOT affected by DFC.

<!-- page: 8 -->
# Page 8 — Slow limit relays (USL, DSL), inspection relay and DOF relay (HEER G+9 auto door)

### USL relay (up / top slow limit), 2 changeover, 110V AC coil
- Coil: USL (TB2-12, N.C. top slow limit) and 0110.
- Contact 1: NC = USL1, C = 0V, NO = -. Contact 2 unused
- When the top slow limit switch opens, the relay drops and the NC contact gives 0V on USL1 -> INPUT-1 FCT.

### DSL relay (down / bottom slow limit), 2 changeover, 110V AC coil
- Coil: DSL (TB2-13, N.C. bottom slow limit) and 0110.
- Contact 1: NC = DSL1, C = 0V, NO = -. Contact 2 unused
- When the bottom slow limit opens, DSL1 = 0V -> INPUT-1 FCB.

### INSPECTION relay, 2 changeover, 24V DC coil
- Coil: + = 24V, - = INS (TB3-4, energised when inspection switch is on).
- Contact 1: NC = -, C = DCOM, NO = SP2 (inspection speed selection on the drive). Contact 2 unused

### DOF relay (door open / level zone), 2 changeover, 24V DC coil
- Coil: + = 24V, - = DOF (TB3-7 level reed).
- Contact 1: NC = -, C = DOPEN1, NO = DOPEN. The door open command (relay card 13 DOPEN1) reaches the door drive (TB8-7 DOPEN) only when the car is in the level zone (level reed made). Contact 2 unused

<!-- page: 9 -->
# Page 9 — Bridge card (brake rectifier), voice card, inspection card (HEER G+9 auto door)

### Bridge card (BC) — brake rectifier
- 1 (AC ~) = 0110, 2 (AC ~) = BR1: AC input. (Drawing labels terminal 2 BR1; the brake contactor outputs are named BRK1 / BRK2 on page 2, check on site.)
- 3 (-) = BR-, 4 (+) = BR+: 110V DC output to the brake coil (TB1-9 BR-, TB1-8 BR+).
- 5 (-), 6 (+), 7 (~), 8 (~): second bridge, unused.

### Voice card (VC) — floor announcement
- 1 = 24V, 2 = 0V (power).
- 3 = A
- 4 = B
- 5 = C
- 6 = D
- 7 = E
- 8 = F
- 9 = G (7 segment floor code, same as TB7-2 to TB7-8)
- 10 = BC (OUTPUT-1 pin 40, TB7-9)
- 11 = -
- 12 = UA (up arrow)
- 13 = DA (down arrow)
- 14 = -
- 15 = 24V
- 16 = -
- 17 = -
- 18 = SPK, 19 = SPK: speaker output (to TB7-12, TB7-13).
- Has a small DIP switch block for settings.

### Inspection card (IC)
- 1 = 24V
- 2 = INS
- 3 = C0 (cabin call button, floor 0)
- 4 = C1 (cabin call button, floor 1)
- 5 = -
- Switch 0 / 1 (inspection OFF / ON), keys up arrow, enter, down arrow, and DOWN and UP push buttons for inspection travel. The card is wired to C0 and C1 (cabin call lines); the drawing does not say which button uses which line.
