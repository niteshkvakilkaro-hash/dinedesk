<?php

return [
    // A new order (website, QR, app).
    'order' => [
        'title' => 'புதிய ஆர்டர் #:number · ₹:total',
        'for' => ':when-க்கு',
        'types' => [
            'dine_in' => 'டைன்-இன்',
            'takeaway' => 'டேக்அவே',
            'delivery' => 'டெலிவரி',
            'room_service' => 'ரூம் சர்வீஸ்',
        ],
    ],
    'reservation' => [
        'title' => 'டேபிள் புக்கிங் · :name',
        'body' => ':count விருந்தினர்கள் · :date, :time · #:code',
        'occasion' => [
            'birthday' => 'பிறந்தநாள்',
            'anniversary' => 'திருமண நாள்',
            'date' => 'டேட்',
            'family' => 'குடும்பம்',
            'business' => 'வணிகம்',
            'other' => 'சிறப்பு நிகழ்வு',
        ],
    ],
    // Hotels: a room booking or an event (banquet) enquiry from the website.
    'hotel' => [
        'room_title' => 'ரூம் புக்கிங் · :name',
        'room_body' => ':check_in → :check_out · #:code',
        'event_title' => 'நிகழ்ச்சி விசாரணை · :name',
        'event_body' => ':type · :date',
        'request_title' => 'அறை :room · :what',
        'requests' => [
            'housekeeping' => 'அறை சுத்தம்',
            'towels' => 'புதிய துண்டுகள்',
            'water' => 'குடிநீர்',
            'toiletries' => 'டாய்லெட்ரீஸ்',
            'laundry' => 'லாண்டரி பிக்கப்',
            'maintenance' => 'ஏதோ சரிசெய்ய வேண்டும்',
            'pillow' => 'கூடுதல் தலையணை',
            'blanket' => 'கூடுதல் போர்வை',
            'wakeup' => 'எழுப்பும் அழைப்பு',
            'checkout' => 'செக்-அவுட்டுக்கு தயார்',
            'other' => 'பிற கோரிக்கை',
        ],
        'event_types' => [
            'wedding' => 'திருமணம்',
            'birthday' => 'பிறந்தநாள்',
            'anniversary' => 'திருமண நாள்',
            'corporate' => 'கார்ப்பரேட் நிகழ்ச்சி',
            'other' => 'பிற நிகழ்ச்சி',
        ],
    ],
    'tiffin' => [
        'title' => 'டிஃபின் கோரிக்கை · :name',
        'body' => ':plan · :date முதல் · :code',
        'default_plan' => 'மீல் பிளான்',
    ],
    // A delivery order given to a rider (Delivery rider role).
    'rider' => [
        'title' => 'டெலிவரி #:number உங்களுக்கு ஒதுக்கப்பட்டது',
        'collect' => 'பணம் ₹:amount வசூலிக்க வேண்டும்',
    ],
    'push_test' => 'சோதனை அறிவிப்பு: இந்தச் சாதனத்தில் புஷ் அறிவிப்புகள் வேலை செய்கின்றன.',
];
