<?php

return [
    // A new order (website, QR, app).
    'order' => [
        'title' => 'ਨਵਾਂ ਆਰਡਰ #:number · ₹:total',
        'for' => ':when ਲਈ',
        'types' => [
            'dine_in' => 'ਡਾਈਨ-ਇਨ',
            'takeaway' => 'ਟੇਕਅਵੇ',
            'delivery' => 'ਡਿਲੀਵਰੀ',
            'room_service' => 'ਰੂਮ ਸਰਵਿਸ',
        ],
    ],
    'reservation' => [
        'title' => 'ਟੇਬਲ ਬੁਕਿੰਗ · :name',
        'body' => ':count ਮਹਿਮਾਨ · :date, :time · #:code',
        'occasion' => [
            'birthday' => 'ਜਨਮਦਿਨ',
            'anniversary' => 'ਵਰ੍ਹੇਗੰਢ',
            'date' => 'ਡੇਟ',
            'family' => 'ਪਰਿਵਾਰ',
            'business' => 'ਬਿਜ਼ਨਸ',
            'other' => 'ਖ਼ਾਸ ਮੌਕਾ',
        ],
    ],
    // Hotels: a room booking or an event (banquet) enquiry from the website.
    'hotel' => [
        'room_title' => 'ਰੂਮ ਬੁਕਿੰਗ · :name',
        'room_body' => ':check_in → :check_out · #:code',
        'event_title' => 'ਸਮਾਗਮ ਬਾਰੇ ਪੁੱਛਗਿੱਛ · :name',
        'event_body' => ':type · :date',
        'request_title' => 'ਕਮਰਾ :room · :what',
        'requests' => [
            'housekeeping' => 'ਕਮਰੇ ਦੀ ਸਫ਼ਾਈ',
            'towels' => 'ਨਵੇਂ ਤੌਲੀਏ',
            'water' => 'ਪੀਣ ਵਾਲਾ ਪਾਣੀ',
            'toiletries' => 'ਟਾਇਲਟਰੀਜ਼',
            'laundry' => 'ਲਾਂਡਰੀ ਪਿਕਅੱਪ',
            'maintenance' => 'ਕੁਝ ਠੀਕ ਕਰਨਾ ਹੈ',
            'pillow' => 'ਵਾਧੂ ਸਿਰਹਾਣਾ',
            'blanket' => 'ਵਾਧੂ ਕੰਬਲ',
            'wakeup' => 'ਵੇਕ-ਅੱਪ ਕਾਲ',
            'checkout' => 'ਚੈੱਕ-ਆਊਟ ਲਈ ਤਿਆਰ',
            'other' => 'ਹੋਰ ਬੇਨਤੀ',
        ],
        'event_types' => [
            'wedding' => 'ਵਿਆਹ',
            'birthday' => 'ਜਨਮਦਿਨ',
            'anniversary' => 'ਵਰ੍ਹੇਗੰਢ',
            'corporate' => 'ਕਾਰਪੋਰੇਟ ਸਮਾਗਮ',
            'other' => 'ਹੋਰ ਸਮਾਗਮ',
        ],
    ],
    'tiffin' => [
        'title' => 'ਟਿਫਿਨ ਦੀ ਬੇਨਤੀ · :name',
        'body' => ':plan · :date ਤੋਂ · :code',
        'default_plan' => 'ਮੀਲ ਪਲਾਨ',
    ],
    // A delivery order given to a rider (Delivery rider role).
    'rider' => [
        'title' => 'ਡਿਲਿਵਰੀ #:number ਤੁਹਾਨੂੰ ਦਿੱਤੀ ਗਈ ਹੈ',
        'collect' => 'ਨਕਦ ₹:amount ਲੈਣੇ ਹਨ',
    ],
    'push_test' => 'ਟੈਸਟ ਅਲਰਟ: ਇਸ ਡਿਵਾਈਸ \'ਤੇ ਪੁਸ਼ ਨੋਟੀਫਿਕੇਸ਼ਨ ਕੰਮ ਕਰ ਰਹੇ ਹਨ।',
];
