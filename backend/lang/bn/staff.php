<?php

return [
    // A new order (website, QR, app).
    'order' => [
        'title' => 'নতুন অর্ডার #:number · ₹:total',
        'for' => ':when-এর জন্য',
        'types' => [
            'dine_in' => 'ডাইন-ইন',
            'takeaway' => 'টেকঅ্যাওয়ে',
            'delivery' => 'ডেলিভারি',
            'room_service' => 'রুম সার্ভিস',
        ],
    ],
    'reservation' => [
        'title' => 'টেবিল বুকিং · :name',
        'body' => ':count জন অতিথি · :date, :time · #:code',
        'occasion' => [
            'birthday' => 'জন্মদিন',
            'anniversary' => 'বিবাহবার্ষিকী',
            'date' => 'ডেট',
            'family' => 'পরিবার',
            'business' => 'ব্যবসা',
            'other' => 'বিশেষ উপলক্ষ',
        ],
    ],
    // Hotels: a room booking or an event (banquet) enquiry from the website.
    'hotel' => [
        'room_title' => 'রুম বুকিং · :name',
        'room_body' => ':check_in → :check_out · #:code',
        'event_title' => 'অনুষ্ঠানের জিজ্ঞাসা · :name',
        'event_body' => ':type · :date',
        'request_title' => 'রুম :room · :what',
        'requests' => [
            'housekeeping' => 'রুম পরিষ্কার',
            'towels' => 'নতুন তোয়ালে',
            'water' => 'পানীয় জল',
            'toiletries' => 'টয়লেট্রিজ',
            'laundry' => 'লন্ড্রি পিকআপ',
            'maintenance' => 'কিছু সারাতে হবে',
            'pillow' => 'অতিরিক্ত বালিশ',
            'blanket' => 'অতিরিক্ত কম্বল',
            'wakeup' => 'ওয়েক-আপ কল',
            'checkout' => 'চেক-আউটের জন্য প্রস্তুত',
            'other' => 'অন্য অনুরোধ',
        ],
        'event_types' => [
            'wedding' => 'বিয়ে',
            'birthday' => 'জন্মদিন',
            'anniversary' => 'বিবাহবার্ষিকী',
            'corporate' => 'কর্পোরেট অনুষ্ঠান',
            'other' => 'অন্য অনুষ্ঠান',
        ],
    ],
    'tiffin' => [
        'title' => 'টিফিনের অনুরোধ · :name',
        'body' => ':plan · :date থেকে · :code',
        'default_plan' => 'মিল প্ল্যান',
    ],
    // A delivery order given to a rider (Delivery rider role).
    'rider' => [
        'title' => 'ডেলিভারি #:number আপনাকে দেওয়া হয়েছে',
        'collect' => 'নগদ ₹:amount নিতে হবে',
    ],
    'push_test' => 'টেস্ট অ্যালার্ট: এই ডিভাইসে পুশ নোটিফিকেশন কাজ করছে।',
];
