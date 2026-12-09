<?php

return [
    // A new order (website, QR, app).
    'order' => [
        'title' => 'ಹೊಸ ಆರ್ಡರ್ #:number · ₹:total',
        'for' => ':when ಕ್ಕೆ',
        'types' => [
            'dine_in' => 'ಡೈನ್-ಇನ್',
            'takeaway' => 'ಟೇಕ್‌ಅವೇ',
            'delivery' => 'ಡೆಲಿವರಿ',
            'room_service' => 'ರೂಮ್ ಸರ್ವಿಸ್',
        ],
    ],
    'reservation' => [
        'title' => 'ಟೇಬಲ್ ಬುಕಿಂಗ್ · :name',
        'body' => ':count ಅತಿಥಿಗಳು · :date, :time · #:code',
        'occasion' => [
            'birthday' => 'ಹುಟ್ಟುಹಬ್ಬ',
            'anniversary' => 'ವಾರ್ಷಿಕೋತ್ಸವ',
            'date' => 'ಡೇಟ್',
            'family' => 'ಕುಟುಂಬ',
            'business' => 'ವ್ಯಾಪಾರ',
            'other' => 'ವಿಶೇಷ ಸಂದರ್ಭ',
        ],
    ],
    // Hotels: a room booking or an event (banquet) enquiry from the website.
    'hotel' => [
        'room_title' => 'ರೂಮ್ ಬುಕಿಂಗ್ · :name',
        'room_body' => ':check_in → :check_out · #:code',
        'event_title' => 'ಕಾರ್ಯಕ್ರಮದ ವಿಚಾರಣೆ · :name',
        'event_body' => ':type · :date',
        'request_title' => 'ಕೊಠಡಿ :room · :what',
        'requests' => [
            'housekeeping' => 'ಕೊಠಡಿ ಸ್ವಚ್ಛತೆ',
            'towels' => 'ಹೊಸ ಟವೆಲ್‌ಗಳು',
            'water' => 'ಕುಡಿಯುವ ನೀರು',
            'toiletries' => 'ಟಾಯ್ಲೆಟ್ರೀಸ್',
            'laundry' => 'ಲಾಂಡ್ರಿ ಪಿಕಪ್',
            'maintenance' => 'ಏನೋ ಸರಿಪಡಿಸಬೇಕು',
            'pillow' => 'ಹೆಚ್ಚುವರಿ ದಿಂಬು',
            'blanket' => 'ಹೆಚ್ಚುವರಿ ಕಂಬಳಿ',
            'wakeup' => 'ವೇಕ್-ಅಪ್ ಕರೆ',
            'checkout' => 'ಚೆಕ್-ಔಟ್‌ಗೆ ಸಿದ್ಧ',
            'other' => 'ಇತರ ವಿನಂತಿ',
        ],
        'event_types' => [
            'wedding' => 'ಮದುವೆ',
            'birthday' => 'ಹುಟ್ಟುಹಬ್ಬ',
            'anniversary' => 'ವಿವಾಹ ವಾರ್ಷಿಕೋತ್ಸವ',
            'corporate' => 'ಕಾರ್ಪೊರೇಟ್ ಕಾರ್ಯಕ್ರಮ',
            'other' => 'ಇತರ ಕಾರ್ಯಕ್ರಮ',
        ],
    ],
    'tiffin' => [
        'title' => 'ಟಿಫಿನ್ ವಿನಂತಿ · :name',
        'body' => ':plan · :date ರಿಂದ · :code',
        'default_plan' => 'ಮೀಲ್ ಪ್ಲಾನ್',
    ],
    // A delivery order given to a rider (Delivery rider role).
    'rider' => [
        'title' => 'ಡೆಲಿವರಿ #:number ನಿಮಗೆ ನೀಡಲಾಗಿದೆ',
        'collect' => 'ನಗದು ₹:amount ಪಡೆಯಬೇಕು',
    ],
    'push_test' => 'ಪರೀಕ್ಷಾ ಅಲರ್ಟ್: ಈ ಸಾಧನದಲ್ಲಿ ಪುಶ್ ನೋಟಿಫಿಕೇಶನ್‌ಗಳು ಕೆಲಸ ಮಾಡುತ್ತಿವೆ.',
];
