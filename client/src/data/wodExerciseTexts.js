// Deutsche Texte in der Du-Form für die Übungen der Tages-Workouts (Absprache Jimmy 08.12.).
// Der Katalog (default-exercises.json) hat die Ausführung auf Deutsch nur in der Sie-Form und teils ungenau übersetzt;
// die App spricht sonst „du“. Englisch kommt unverändert aus dem Katalog (instructions_en / description_en).
// Ein Test (wodExerciseTexts.test.js) hält diese Liste mit data/wods.js und dem Katalog abgeglichen und sorgt dafür,
// dass hier nie Sie-Formen stehen.
// Format je Übung (Schlüssel = Katalog-ID): { description?: Beschreibung nur wenn der Katalog sie in Sie-Form hat, steps: [...] }

const REPEAT = 'Wiederhole die Bewegung so oft, wie das Workout es vorgibt.'

export const WOD_EXERCISE_TEXTS_DE = Object.freeze({
  // 3/4 sit-up
  '0001': { steps: [
    'Lege dich flach auf den Rücken, die Knie sind gebeugt und die Füße stehen flach auf dem Boden.',
    'Lege die Hände hinter den Kopf, die Ellbogen zeigen nach außen.',
    'Spanne den Bauch an, hebe den Oberkörper langsam vom Boden und rolle dich nach vorn, bis der Oberkörper etwa 45 Grad erreicht.',
    'Halte oben kurz inne und senke den Oberkörper dann langsam wieder in die Ausgangsposition.',
    REPEAT
  ] },
  // barbell deadlift
  '0032': { steps: [
    'Stelle dich mit schulterbreit geöffneten Füßen hin, die Langhantel liegt vor dir auf dem Boden.',
    'Beuge die Knie und kippe die Hüfte nach hinten, um den Oberkörper zu senken. Greife die Stange im Obergriff, die Hände etwas weiter als schulterbreit.',
    'Halte den Rücken gerade und die Brust oben, drücke dich durch die Fersen nach oben und hebe die Stange vom Boden, indem du Hüfte und Knie streckst.',
    'Stehe aufrecht, spanne das Gesäß an und halte den Rumpf fest.',
    'Senke die Stange wieder zum Boden ab, indem du Hüfte und Knie beugst und den Rücken gerade hältst.',
    REPEAT
  ] },
  // dumbbell step-up
  '0431': { steps: [
    'Stelle dich vor eine Bank oder Stufe, in jeder Hand eine Kurzhantel, die Handflächen zeigen zum Körper.',
    'Setze den rechten Fuß auf die Bank oder Stufe, der ganze Fuß hat Kontakt mit der Fläche.',
    'Drücke dich durch die rechte Ferse nach oben und hebe den Körper auf die Bank, bis das rechte Bein gestreckt ist.',
    'Stelle den linken Fuß dazu und stehe oben ganz aufrecht.',
    'Steige zuerst mit dem linken, dann mit dem rechten Fuß wieder hinunter in die Ausgangsposition.',
    'Wiederhole die Bewegung so oft, wie das Workout es vorgibt, und wechsle dann das Bein.'
  ] },
  // flutter kicks
  '0459': {
    description: 'Flatterkicks sind eine Körpergewichtsübung in Rückenlage: Du hebst die Beine vom Boden und bewegst sie abwechselnd flatternd auf und ab. Die Übung beansprucht vor allem das Gesäß, dazu die Hüftbeuger und den unteren Bauch.',
    steps: [
      'Lege dich flach auf den Rücken, die Beine sind gestreckt und die Hände liegen neben dem Körper.',
      'Spanne den Rumpf an und hebe die Beine etwa 15 cm vom Boden.',
      'Halte die Beine gestreckt und hebe abwechselnd ein Bein etwas höher als das andere.',
      'Führe diese flatternde Bewegung so lange aus, wie das Workout es vorgibt.'
    ]
  },
  // handstand push-up
  '0471': { steps: [
    'Suche dir eine freie Wand, drehe dich von ihr weg und stelle dich ein paar Schritte entfernt hin.',
    'Setze die Hände schulterbreit auf den Boden und steige mit den Füßen an der Wand hoch, bis du im Handstand bist.',
    'Beuge die Ellbogen und senke den Kopf zum Boden, der Körper bleibt in einer geraden Linie.',
    'Drücke dich durch die Hände nach oben und strecke die Arme, bis du wieder in der Ausgangsposition bist.',
    REPEAT
  ] },
  // jump squat
  '0514': { steps: [
    'Stelle dich mit schulterbreit geöffneten Füßen hin.',
    'Gehe in die Kniebeuge: Beuge die Knie und schiebe die Hüfte nach hinten.',
    'Springe kraftvoll vom Boden ab und strecke dabei Hüfte, Knie und Fußgelenke.',
    'Schwinge die Arme in der Luft nach vorn, um das Gleichgewicht zu halten.',
    'Lande weich auf den Fußballen und gehe sofort in die nächste Wiederholung.',
    REPEAT
  ] },
  // front squat kettlebell
  '0533': { steps: [
    'Stelle dich mit schulterbreit geöffneten Füßen hin, die Zehen zeigen leicht nach außen.',
    'Halte die Kettlebell mit beiden Händen vor der Brust, nah am Körper.',
    'Spanne den Rumpf an, halte die Brust oben und senke die Hüfte nach unten und hinten, als würdest du dich auf einen Stuhl setzen.',
    'Gehe so tief, dass die Oberschenkel parallel zum Boden sind, oder so tief, wie es für dich bequem ist.',
    'Drücke dich durch die Fersen wieder hoch und spanne oben das Gesäß an.',
    REPEAT
  ] },
  // kettlebell goblet squat
  '0534': { steps: [
    'Stelle dich mit schulterbreit geöffneten Füßen hin und halte eine Kettlebell mit beiden Händen dicht an der Brust.',
    'Halte die Brust oben und den Rumpf angespannt und senke dich in die Kniebeuge, indem du Knie und Hüfte beugst.',
    'Gehe weiter nach unten, bis die Oberschenkel parallel zum Boden sind, oder so tief, wie es für dich bequem ist.',
    'Halte unten kurz inne und drücke dich dann durch die Fersen zurück in die Ausgangsposition.',
    REPEAT
  ] },
  // kettlebell swing
  '0549': { steps: [
    'Stelle dich mit schulterbreit geöffneten Füßen hin, die Zehen zeigen leicht nach außen.',
    'Halte die Kettlebell mit beiden Händen vor dem Körper, die Arme sind gestreckt.',
    'Beuge die Knie leicht und kippe die Hüfte nach hinten, indem du den Po nach hinten schiebst.',
    'Schwinge die Kettlebell zwischen den Beinen nach hinten, halte dabei die Arme gestreckt und den Rücken flach.',
    'Schiebe die Hüfte kraftvoll nach vorn und schwinge die Kettlebell mit dem Schwung aus der Hüfte bis auf Schulterhöhe.',
    'Lasse die Kettlebell wieder zwischen den Beinen nach unten schwingen und wiederhole die Bewegung so oft, wie das Workout es vorgibt.'
  ] },
  // kettlebell thruster
  '0550': { steps: [
    'Stelle dich mit schulterbreit geöffneten Füßen hin und halte eine Kettlebell mit beiden Händen vor der Brust, die Handflächen zeigen zueinander.',
    'Gehe in die Kniebeuge: Beuge die Knie und schiebe die Hüfte nach hinten, die Brust bleibt oben und der Rücken gerade.',
    'Drücke dich unten kraftvoll durch die Fersen nach oben und drücke dabei gleichzeitig die Kettlebell über den Kopf.',
    'Strecke die Arme oben vollständig durch.',
    'Führe die Kettlebell in umgekehrter Richtung zurück: Beuge die Ellbogen und senke das Gewicht wieder vor die Brust.',
    REPEAT
  ] },
  // mountain climber
  '0630': { steps: [
    'Gehe in die hohe Plank-Position (Liegestütz-Haltung): Die Hände stehen direkt unter den Schultern und der Körper bildet eine gerade Linie.',
    'Spanne den Rumpf an und ziehe das rechte Knie zur Brust. Wechsle dann schnell und ziehe das linke Knie zur Brust.',
    'Wechsle die Beine weiter in einer laufenden Bewegung ab, halte die Hüfte niedrig und den Rumpf angespannt.',
    'Behalte ein gleichmäßiges Tempo bei und atme ruhig weiter.',
    REPEAT
  ] },
  // power clean
  '0648': { steps: [
    'Beginne mit der Langhantel vor dir auf dem Boden, die Füße stehen schulterbreit.',
    'Gehe nach unten und greife die Stange im Obergriff, etwas weiter als schulterbreit.',
    'Halte den Rücken gerade und die Brust oben, hebe die Stange vom Boden und strecke dabei Hüfte und Knie.',
    'Wenn die Stange die Oberschenkelmitte erreicht, ziehe sie explosiv nach oben, zucke mit den Schultern und ziehe die Ellbogen hoch und nach außen.',
    'Wenn die Stange ihren höchsten Punkt erreicht, tauche schnell darunter, drehe die Ellbogen nach vorn und fange die Stange auf den Schultern in der Front-Kniebeuge auf.',
    'Stehe mit der Stange auf und strecke Hüfte und Knie vollständig.',
    'Senke die Stange kontrolliert zurück in die Ausgangsposition und behalte das Gewicht dabei die ganze Zeit unter Kontrolle.',
    REPEAT
  ] },
  // pull-up
  '0652': { steps: [
    'Hänge dich an eine Klimmzugstange, die Handflächen zeigen von dir weg und die Arme sind ganz gestreckt.',
    'Spanne den Rumpf an und ziehe die Schulterblätter zusammen.',
    'Ziehe dich nach oben zur Stange, indem du die Ellbogen beugst und die Brust zur Stange bringst.',
    'Halte oben kurz inne und senke dich dann langsam wieder in die Ausgangsposition.',
    REPEAT
  ] },
  // push-up
  '0662': { steps: [
    'Gehe in die hohe Plank-Position (Liegestütz-Haltung): Die Hände sind etwas weiter als schulterbreit geöffnet und die Füße stehen zusammen.',
    'Spanne den Rumpf an und senke den Körper zum Boden, indem du die Ellbogen beugst. Der Körper bleibt in einer geraden Linie.',
    'Halte kurz inne, wenn die Brust knapp über dem Boden ist, und drücke dich dann durch Strecken der Arme zurück nach oben.',
    REPEAT
  ] },
  // russian twist
  '0687': { steps: [
    'Setze dich auf den Boden, die Knie sind gebeugt und die Füße stehen flach auf dem Boden.',
    'Lehne dich leicht zurück, halte den Rücken gerade und den Rumpf angespannt.',
    'Halte die Hände vor der Brust zusammen oder nimm ein Gewicht, wenn du möchtest.',
    'Hebe die Füße vom Boden und balanciere auf den Sitzbeinhöckern.',
    'Drehe den Oberkörper nach rechts und führe Hände oder Gewicht zur rechten Körperseite.',
    'Halte kurz inne, drehe den Oberkörper dann nach links und führe Hände oder Gewicht zur linken Körperseite.',
    'Wechsle die Seiten weiter ab, so oft, wie das Workout es vorgibt.'
  ] },
  // burpee
  '1160': { steps: [
    'Beginne im Stand mit schulterbreit geöffneten Füßen.',
    'Gehe in die Hocke und setze die Hände vor dir auf den Boden.',
    'Springe oder trete mit den Füßen zurück in die Liegestütz-Position.',
    'Mache einen Liegestütz und halte den Körper dabei in einer geraden Linie.',
    'Springe mit den Füßen zurück in die Hocke.',
    'Springe kraftvoll nach oben und strecke die Arme über den Kopf.',
    'Lande weich und gehe sofort wieder in die Hocke, um die nächste Wiederholung zu beginnen.'
  ] },
  // walking lunge
  '1460': { steps: [
    'Stelle dich mit schulterbreit geöffneten Füßen hin.',
    'Mache mit dem rechten Bein einen Schritt nach vorn und senke den Körper in den Ausfallschritt.',
    'Halte den Oberkörper aufrecht und das vordere Knie über dem Knöchel.',
    'Drücke dich mit dem rechten Fuß ab, bringe den linken Fuß nach vorn und gehe mit dem linken Bein in den nächsten Ausfallschritt.',
    'Wechsle weiter die Beine ab und gehe dabei vorwärts, in einem kontrollierten und gleichmäßigen Tempo.',
    REPEAT
  ] },
  // farmers walk
  '2133': {
    description: 'Der Farmer’s Walk ist eine funktionelle Kraftübung: Du gehst mit einer Hantel in jeder Hand und beanspruchst dabei Oberschenkel, Waden, Unterarme und Rumpf. Er verbessert die Griffkraft, die Rumpfstabilität und die allgemeine Fitness.',
    steps: [
      'Stelle dich aufrecht hin, in jeder Hand eine Hantel, die Handflächen zeigen zu deinen Seiten.',
      'Halte den Rücken gerade und die Schultern zurück.',
      'Mache kleine, kontrollierte Schritte nach vorn und behalte dabei eine aufrechte Haltung.',
      'Gehe so weit oder so lange, wie das Workout es vorgibt.',
      'Zum Schluss bleibst du stehen und senkst die Hanteln vorsichtig neben dich ab.'
    ]
  },
  // jump rope
  '2612': { steps: [
    'Halte die Griffe des Springseils fest, die Handflächen zeigen nach innen.',
    'Stelle dich mit schulterbreit geöffneten Füßen und leicht gebeugten Knien hin.',
    'Schwinge das Seil über den Kopf und springe darüber, wenn es auf deine Füße zukommt.',
    'Lande weich auf den Fußballen und springe erneut, wenn das Seil wieder herumkommt.',
    'Springe so lange weiter, wie das Workout es vorgibt.'
  ] },
  // barbell thruster
  '3305': { steps: [
    'Stelle dich mit schulterbreit geöffneten Füßen hin und halte eine Langhantel im Obergriff auf Schulterhöhe.',
    'Gehe in die Kniebeuge: Beuge die Knie und schiebe die Hüfte nach hinten.',
    'Drücke dich unten kraftvoll durch die Fersen nach oben und drücke dabei gleichzeitig die Langhantel über den Kopf.',
    'Senke die Langhantel wieder auf Schulterhöhe, während du zurück in die Kniebeuge gehst.',
    REPEAT
  ] },
  // bodyweight squat
  '3533': { steps: [
    'Stelle dich mit schulterbreit geöffneten Füßen hin.',
    'Senke den Körper, indem du die Knie beugst und die Hüfte nach hinten schiebst, als würdest du dich auf einen Stuhl setzen.',
    'Halte die Brust oben und den Rücken gerade.',
    'Gehe so tief, dass die Oberschenkel parallel zum Boden sind.',
    'Drücke dich durch die Fersen zurück in die Ausgangsposition.',
    REPEAT
  ] },
  // plank
  '9019': {
    description: 'Die Plank ist eine Halteübung im Unterarmstütz: Der Körper bildet eine gerade Linie von Kopf bis Ferse. Sie trainiert die gesamte Rumpfmuskulatur und ist die Grundübung für Körperspannung.',
    steps: [
      'Stütze dich auf Unterarme und Fußspitzen, die Ellbogen stehen direkt unter den Schultern.',
      'Spanne Bauch und Gesäß an, sodass der Körper eine gerade Linie bildet.',
      'Schaue zum Boden: Der Rücken hängt nicht durch und das Gesäß ragt nicht nach oben.',
      'Halte die Position für die vorgegebene Zeit und atme ruhig weiter.'
    ]
  },
  // star jump (male)
  '3223': { steps: [
    'Stelle dich mit schulterbreit geöffneten Füßen hin, die Arme hängen an den Seiten.',
    'Beuge die Knie leicht und springe kraftvoll nach oben.',
    'Spreize im Sprung die Beine und strecke die Arme seitlich aus, sodass dein Körper in der Luft einen Stern bildet.',
    'Lande weich auf den Fußballen, die Knie bleiben leicht gebeugt.',
    REPEAT
  ] },
  // dumbbell push press
  '1700': {
    description: 'Das Kurzhantel-Push-Press ist eine Ganzkörper-Kraftübung: Du holst mit einem kleinen Kniebeugen-Schwung Schwung und drückst die Hanteln über den Kopf. Sie trainiert vor allem die Schultern, dazu Trizeps und Rumpf.',
    steps: [
      'Stelle dich schulterbreit hin und halte in jeder Hand eine Kurzhantel auf Schulterhöhe.',
      'Beuge die Knie leicht und senke dich ein kleines Stück ab. Strecke dann kraftvoll die Beine und drücke die Hanteln über den Kopf.',
      'Strecke die Arme oben ganz aus und senke die Hanteln dann kontrolliert wieder auf Schulterhöhe ab.',
      REPEAT
    ]
  },
  // kettlebell sumo high pull
  '0548': { steps: [
    'Stelle dich mit den Füßen weiter als schulterbreit hin, die Zehen zeigen nach außen.',
    'Halte eine Kettlebell mit beiden Händen vor dem Körper, die Arme sind nach unten gestreckt.',
    'Beuge die Knie und senke die Hüfte in die Hocke, der Rücken bleibt gerade.',
    'Drücke dich durch die Fersen nach oben, strecke Hüfte und Knie kraftvoll und ziehe die Kettlebell in Richtung Kinn.',
    'Halte beim Hochziehen die Ellbogen hoch und weit außen und ziehe die Schulterblätter zusammen.',
    'Senke die Kettlebell zurück in die Ausgangsposition und wiederhole die Bewegung.'
  ] },
  // wall sit
  '9024': {
    description: 'Der Wall Sit ist eine Halteübung für die Beine: Dein Rücken lehnt an der Wand, Hüfte und Knie sind im rechten Winkel gebeugt, als würdest du auf einem unsichtbaren Stuhl sitzen. Er trainiert vor allem den Quadrizeps.',
    steps: [
      'Stelle dich mit dem Rücken an eine Wand, die Füße stehen etwa einen Schritt von der Wand entfernt.',
      'Rutsche an der Wand nach unten, bis Hüfte und Knie im rechten Winkel gebeugt sind.',
      'Die Knie stehen über den Füßen, der Rücken bleibt an der Wand und die Hände liegen nicht auf den Oberschenkeln.',
      'Halte die Position für die geplante Zeit und rutsche dann wieder nach oben.'
    ]
  }
})

/** Deutsche Du-Texte zu einer Katalog-ID, sonst null. */
export function getWodExerciseTextDe(exerciseId) {
  return WOD_EXERCISE_TEXTS_DE[String(exerciseId)] || null
}
