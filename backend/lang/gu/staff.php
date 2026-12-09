<?php

return [
    // A new order (website, QR, app).
    'order' => [
        'title' => 'નવો ઓર્ડર #:number · ₹:total',
        'for' => ':when માટે',
        'types' => [
            'dine_in' => 'ડાઇન-ઇન',
            'takeaway' => 'ટેકઅવે',
            'delivery' => 'ડિલિવરી',
            'room_service' => 'રૂમ સર્વિસ',
        ],
    ],
    'reservation' => [
        'title' => 'ટેબલ બુકિંગ · :name',
        'body' => ':count મહેમાન · :date, :time વાગ્યે · #:code',
        'occasion' => [
            'birthday' => 'જન્મદિવસ',
            'anniversary' => 'વર્ષગાંઠ',
            'date' => 'ડેટ',
            'family' => 'પરિવાર',
            'business' => 'બિઝનેસ',
            'other' => 'ખાસ પ્રસંગ',
        ],
    ],
    // Hotels: a room booking or an event (banquet) enquiry from the website.
    'hotel' => [
        'room_title' => 'રૂમ બુકિંગ · :name',
        'room_body' => ':check_in → :check_out · #:code',
        'event_title' => 'પ્રસંગની પૂછપરછ · :name',
        'event_body' => ':type · :date',
        'request_title' => 'રૂમ :room · :what',
        'requests' => [
            'housekeeping' => 'રૂમ સફાઈ',
            'towels' => 'નવા ટુવાલ',
            'water' => 'પીવાનું પાણી',
            'toiletries' => 'ટોઇલેટરીઝ',
            'laundry' => 'લોન્ડ્રી પિકઅપ',
            'maintenance' => 'કંઈક ઠીક કરવાનું છે',
            'pillow' => 'વધારાનું ઓશીકું',
            'blanket' => 'વધારાનો ધાબળો',
            'wakeup' => 'વેક-અપ કૉલ',
            'checkout' => 'ચેક-આઉટ માટે તૈયાર',
            'other' => 'અન્ય વિનંતી',
        ],
        'event_types' => [
            'wedding' => 'લગ્ન',
            'birthday' => 'જન્મદિવસ',
            'anniversary' => 'લગ્નતિથિ',
            'corporate' => 'કોર્પોરેટ ઇવેન્ટ',
            'other' => 'અન્ય પ્રસંગ',
        ],
    ],
    'tiffin' => [
        'title' => 'ટિફિનની વિનંતી · :name',
        'body' => ':plan · :date થી · :code',
        'default_plan' => 'મીલ પ્લાન',
    ],
    // A delivery order given to a rider (Delivery rider role).
    'rider' => [
        'title' => 'ડિલિવરી #:number તમને સોંપાઈ છે',
        'collect' => 'રોકડા ₹:amount લેવાના છે',
    ],
    'push_test' => 'ટેસ્ટ એલર્ટ: આ ડિવાઇસ પર પુશ નોટિફિકેશન કામ કરે છે.',
];
