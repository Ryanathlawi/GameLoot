interface BrandMarkProps {
    className?: string;
}

function BrandMark({className}: BrandMarkProps) {
    return (
        <svg className={className} viewBox="0 0 48 48" aria-hidden="true" focusable="false">
            <circle cx="24" cy="24" r="22" fill="#FFC34D"/>
            <circle cx="24" cy="24" r="22" fill="none" stroke="#E89A12" strokeWidth="2"/>
            <circle cx="24" cy="24" r="16.5" fill="none" stroke="#E89A12" strokeWidth="1.6" strokeDasharray="2.2 2.6"/>
            <path d="M14.2 20.4h3.2v-3.2h3.6v3.2h3.2V24h-3.2v3.2h-3.6V24h-3.2Z" fill="#1A1433" transform="translate(-1.2 0.4)"/>
            <circle cx="30.2" cy="21.2" r="2.5" fill="#1A1433"/>
            <circle cx="34.6" cy="25.6" r="2.5" fill="#1A1433"/>
            <path d="M13 14.5a14 14 0 0 1 9-5.2" fill="none" stroke="#FFE3A3" strokeWidth="2" strokeLinecap="round"/>
        </svg>
    );
}

export default BrandMark;
