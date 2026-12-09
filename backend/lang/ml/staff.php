<?php

return [
    // A new order (website, QR, app).
    'order' => [
        'title' => 'പുതിയ ഓർഡർ #:number · ₹:total',
        'for' => ':when-ന്',
        'types' => [
            'dine_in' => 'ഡൈൻ-ഇൻ',
            'takeaway' => 'ടേക്ക്എവേ',
            'delivery' => 'ഡെലിവറി',
            'room_service' => 'റൂം സർവീസ്',
        ],
    ],
    'reservation' => [
        'title' => 'ടേബിൾ ബുക്കിംഗ് · :name',
        'body' => ':count അതിഥികൾ · :date, :time · #:code',
        'occasion' => [
            'birthday' => 'ജന്മദിനം',
            'anniversary' => 'വാർഷികം',
            'date' => 'ഡേറ്റ്',
            'family' => 'കുടുംബം',
            'business' => 'ബിസിനസ്',
            'other' => 'പ്രത്യേക അവസരം',
        ],
    ],
    // Hotels: a room booking or an event (banquet) enquiry from the website.
    'hotel' => [
        'room_title' => 'റൂം ബുക്കിംഗ് · :name',
        'room_body' => ':check_in → :check_out · #:code',
        'event_title' => 'പരിപാടിയെക്കുറിച്ചുള്ള അന്വേഷണം · :name',
        'event_body' => ':type · :date',
        'request_title' => 'മുറി :room · :what',
        'requests' => [
            'housekeeping' => 'മുറി വൃത്തിയാക്കൽ',
            'towels' => 'പുതിയ ടവ്വലുകൾ',
            'water' => 'കുടിവെള്ളം',
            'toiletries' => 'ടോയ്‌ലറ്ററീസ്',
            'laundry' => 'ലോൺട്രി പിക്കപ്പ്',
            'maintenance' => 'എന്തോ ശരിയാക്കണം',
            'pillow' => 'അധിക തലയിണ',
            'blanket' => 'അധിക പുതപ്പ്',
            'wakeup' => 'വേക്ക്-അപ്പ് കോൾ',
            'checkout' => 'ചെക്ക്-ഔട്ടിന് തയ്യാർ',
            'other' => 'മറ്റ് അഭ്യർത്ഥന',
        ],
        'event_types' => [
            'wedding' => 'വിവാഹം',
            'birthday' => 'ജന്മദിനം',
            'anniversary' => 'വിവാഹ വാർഷികം',
            'corporate' => 'കോർപ്പറേറ്റ് പരിപാടി',
            'other' => 'മറ്റ് പരിപാടി',
        ],
    ],
    'tiffin' => [
        'title' => 'ടിഫിൻ അഭ്യർത്ഥന · :name',
        'body' => ':plan · :date മുതൽ · :code',
        'default_plan' => 'മീൽ പ്ലാൻ',
    ],
    // A delivery order given to a rider (Delivery rider role).
    'rider' => [
        'title' => 'ഡെലിവറി #:number നിങ്ങൾക്ക് നൽകി',
        'collect' => 'പണം ₹:amount വാങ്ങണം',
    ],
    'push_test' => 'ടെസ്റ്റ് അലേർട്ട്: ഈ ഉപകരണത്തിൽ പുഷ് നോട്ടിഫിക്കേഷനുകൾ പ്രവർത്തിക്കുന്നു.',
];
